import express from "express";
import {
  cartItemBodySchema,
  getDatabaseUrl,
  getPool,
  getServiceBasePath,
  optionalEnv,
  requireAuth,
  sendError,
  validateBody,
  verifyDatabaseConnection,
  type AuthenticatedRequest,
} from "@shopflow/shared";
import { runMigrations } from "./migrate.js";

let migrationsRan = false;

export async function ensureReady(): Promise<void> {
  const pool = getPool(getDatabaseUrl());
  await verifyDatabaseConnection(pool);
  if (!migrationsRan) {
    await runMigrations(pool);
    migrationsRan = true;
  }
}

async function enrichCartItems(
  items: Array<{ id: string; product_id: string; quantity: number }>
): Promise<
  Array<{
    id: string;
    productId: string;
    quantity: number;
    productName?: string;
    pricePence?: number;
  }>
> {
  const catalogUrl = optionalEnv("CATALOG_SERVICE_URL", "http://localhost:3002");
  return Promise.all(
    items.map(async (item) => {
      try {
        const res = await fetch(`${catalogUrl}/products/${item.product_id}`);
        if (!res.ok) {
          return { id: item.id, productId: item.product_id, quantity: item.quantity };
        }
        const product = (await res.json()) as { name: string; pricePence: number };
        return {
          id: item.id,
          productId: item.product_id,
          quantity: item.quantity,
          productName: product.name,
          pricePence: product.pricePence,
        };
      } catch {
        return { id: item.id, productId: item.product_id, quantity: item.quantity };
      }
    })
  );
}

export function createApp(): express.Application {
  const app = express();
  app.use(express.json());

  app.use((req, _res, next) => {
    const base = getServiceBasePath();
    if (base && (req.url === base || req.url.startsWith(`${base}/`))) {
      req.url = req.url.slice(base.length) || "/";
    }
    next();
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "cart-service" });
  });

  const cartPaths = ["/cart", "/"];

  app.get(cartPaths, requireAuth(), async (req: AuthenticatedRequest, res, next) => {
    try {
      await ensureReady();
      const pool = getPool(getDatabaseUrl());
      const result = await pool.query<{ id: string; product_id: string; quantity: number }>(
        `SELECT id, product_id, quantity FROM cart.items WHERE user_id = $1 ORDER BY created_at ASC`,
        [req.user!.sub]
      );
      const items = await enrichCartItems(result.rows);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post(cartPaths, requireAuth(), validateBody(cartItemBodySchema), async (req, res, next) => {
    try {
      await ensureReady();
      const { productId, quantity } = req.body;
      const userId = (req as AuthenticatedRequest).user!.sub;
      const pool = getPool(getDatabaseUrl());
      const result = await pool.query<{ id: string; product_id: string; quantity: number }>(
        `INSERT INTO cart.items (user_id, product_id, quantity)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, product_id)
         DO UPDATE SET quantity = cart.items.quantity + EXCLUDED.quantity, updated_at = NOW()
         RETURNING id, product_id, quantity`,
        [userId, productId, quantity]
      );
      const [item] = await enrichCartItems(result.rows);
      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  app.delete("/cart/:productId", requireAuth(), async (req: AuthenticatedRequest, res, next) => {
    try {
      await ensureReady();
      const pool = getPool(getDatabaseUrl());
      const result = await pool.query(
        `DELETE FROM cart.items WHERE user_id = $1 AND product_id = $2 RETURNING id`,
        [req.user!.sub, req.params.productId]
      );
      if (result.rowCount === 0) {
        sendError(res, 404, "Cart item not found.");
        return;
      }
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.delete(cartPaths, requireAuth(), async (req: AuthenticatedRequest, res, next) => {
    try {
      await ensureReady();
      const pool = getPool(getDatabaseUrl());
      await pool.query(`DELETE FROM cart.items WHERE user_id = $1`, [req.user!.sub]);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.use((_req, res) => sendError(res, 404, "Not found"));

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    const message = err instanceof Error ? err.message : "Internal server error";
    if (message.includes("Cannot reach PostgreSQL")) {
      sendError(res, 503, message);
      return;
    }
    sendError(res, 500, "Internal server error");
  });

  return app;
}