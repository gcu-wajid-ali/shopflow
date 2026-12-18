import express from "express";
import {
  getDatabaseUrl,
  getInternalServiceSecret,
  getPool,
  getServiceBasePath,
  INTERNAL_SECRET_HEADER,
  optionalEnv,
  requireAuth,
  sendError,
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

type CartItem = {
  id: string;
  productId: string;
  quantity: number;
  productName?: string;
  pricePence?: number;
};

async function fetchUserCart(authHeader: string): Promise<CartItem[]> {
  const cartUrl = optionalEnv("CART_SERVICE_URL", "http://localhost:3003");
  const res = await fetch(`${cartUrl}/cart`, { headers: { Authorization: authHeader } });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Cart service responded with ${res.status}`);
  }
  const data = (await res.json()) as { items: CartItem[] };
  return data.items;
}

async function clearUserCart(authHeader: string): Promise<void> {
  const cartUrl = optionalEnv("CART_SERVICE_URL", "http://localhost:3003");
  await fetch(`${cartUrl}/cart`, { method: "DELETE", headers: { Authorization: authHeader } });
}

async function notifyOrderPlaced(userId: string, orderId: string, totalPence: number): Promise<void> {
  const notifyUrl = optionalEnv("NOTIFICATION_SERVICE_URL", "http://localhost:3005");
  const message = `Your ShopFlow order ${orderId} totalling £${(totalPence / 100).toFixed(2)} has been placed.`;
  try {
    const res = await fetch(`${notifyUrl}/notify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [INTERNAL_SECRET_HEADER]: getInternalServiceSecret(),
      },
      body: JSON.stringify({ userId, orderId, message, channel: "email" }),
    });
    if (!res.ok) {
      console.warn("[order-service] Notification service returned", res.status);
    }
  } catch (err) {
    console.warn("[order-service] Failed to notify:", err instanceof Error ? err.message : err);
  }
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
    res.json({ status: "ok", service: "order-service" });
  });

  const orderPaths = ["/orders", "/"];

  app.get(orderPaths, requireAuth(), async (req: AuthenticatedRequest, res, next) => {
    try {
      await ensureReady();
      const pool = getPool(getDatabaseUrl());
      const ordersResult = await pool.query<{
        id: string;
        user_id: string;
        status: string;
        total_pence: number;
        created_at: Date;
      }>(
        `SELECT id, user_id, status, total_pence, created_at
         FROM orders.orders WHERE user_id = $1 ORDER BY created_at DESC`,
        [req.user!.sub]
      );
      const orders = await Promise.all(
        ordersResult.rows.map(async (order) => {
          const itemsResult = await pool.query<{
            product_id: string;
            product_name: string;
            quantity: number;
            unit_price_pence: number;
          }>(
            `SELECT product_id, product_name, quantity, unit_price_pence
             FROM orders.order_items WHERE order_id = $1`,
            [order.id]
          );
          return {
            id: order.id,
            userId: order.user_id,
            status: order.status,
            totalPence: order.total_pence,
            createdAt: order.created_at.toISOString(),
            items: itemsResult.rows.map((i) => ({
              productId: i.product_id,
              productName: i.product_name,
              quantity: i.quantity,
              unitPricePence: i.unit_price_pence,
            })),
          };
        })
      );
      res.json({ orders });
    } catch (err) {
      next(err);
    }
  });

  app.post(orderPaths, requireAuth(), async (req: AuthenticatedRequest, res, next) => {
    const authHeader = req.header("authorization") ?? "";
    try {
      await ensureReady();
      const cartItems = await fetchUserCart(authHeader);
      if (cartItems.length === 0) {
        sendError(res, 400, "Your cart is empty. Add items before placing an order.");
        return;
      }
      for (const item of cartItems) {
        if (!item.pricePence || !item.productName) {
          sendError(res, 400, `Product ${item.productId} is unavailable in the catalogue.`);
          return;
        }
      }
      const totalPence = cartItems.reduce((sum, i) => sum + i.pricePence! * i.quantity, 0);
      const pool = getPool(getDatabaseUrl());
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const orderResult = await client.query<{
          id: string;
          user_id: string;
          status: string;
          total_pence: number;
          created_at: Date;
        }>(
          `INSERT INTO orders.orders (user_id, status, total_pence)
           VALUES ($1, 'placed', $2)
           RETURNING id, user_id, status, total_pence, created_at`,
          [req.user!.sub, totalPence]
        );
        const order = orderResult.rows[0];
        for (const item of cartItems) {
          await client.query(
            `INSERT INTO orders.order_items (order_id, product_id, product_name, quantity, unit_price_pence)
             VALUES ($1, $2, $3, $4, $5)`,
            [order.id, item.productId, item.productName, item.quantity, item.pricePence]
          );
        }
        await client.query("COMMIT");
        await clearUserCart(authHeader);
        void notifyOrderPlaced(req.user!.sub, order.id, totalPence);
        res.status(201).json({
          id: order.id,
          userId: order.user_id,
          status: order.status,
          totalPence: order.total_pence,
          createdAt: order.created_at.toISOString(),
          items: cartItems.map((i) => ({
            productId: i.productId,
            productName: i.productName!,
            quantity: i.quantity,
            unitPricePence: i.pricePence!,
          })),
        });
      } catch (txErr) {
        await client.query("ROLLBACK");
        throw txErr;
      } finally {
        client.release();
      }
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
    if (message.includes("Cart service")) {
      sendError(res, 502, message);
      return;
    }
    sendError(res, 500, "Internal server error");
  });

  return app;
}