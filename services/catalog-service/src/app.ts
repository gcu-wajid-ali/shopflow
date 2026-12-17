import express from "express";
import {
  getDatabaseUrl,
  getPool,
  getServiceBasePath,
  productCreateSchema,
  sendError,
  validateBody,
  verifyDatabaseConnection,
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

function mapProduct(row: {
  id: string;
  name: string;
  description: string | null;
  price_pence: number;
  stock: number;
  sku: string | null;
  created_at: Date;
}) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    pricePence: row.price_pence,
    stock: row.stock,
    sku: row.sku,
    createdAt: row.created_at.toISOString(),
  };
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
    res.json({ status: "ok", service: "catalog-service" });
  });

  app.get("/products", async (_req, res, next) => {
    try {
      await ensureReady();
      const pool = getPool(getDatabaseUrl());
      const result = await pool.query(
        `SELECT id, name, description, price_pence, stock, sku, created_at
         FROM catalog.products ORDER BY created_at ASC`
      );
      res.json({ products: result.rows.map(mapProduct) });
    } catch (err) {
      next(err);
    }
  });

  app.get("/products/:id", async (req, res, next) => {
    try {
      await ensureReady();
      const pool = getPool(getDatabaseUrl());
      const result = await pool.query(
        `SELECT id, name, description, price_pence, stock, sku, created_at
         FROM catalog.products WHERE id = $1`,
        [req.params.id]
      );
      if (result.rowCount === 0) {
        sendError(res, 404, "Product not found.");
        return;
      }
      res.json(mapProduct(result.rows[0]));
    } catch (err) {
      next(err);
    }
  });

  app.post("/products", validateBody(productCreateSchema), async (req, res, next) => {
    try {
      await ensureReady();
      const { name, description, pricePence, stock, sku } = req.body;
      const pool = getPool(getDatabaseUrl());
      const result = await pool.query(
        `INSERT INTO catalog.products (name, description, price_pence, stock, sku)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, description, price_pence, stock, sku, created_at`,
        [name, description ?? null, pricePence, stock ?? 0, sku ?? null]
      );
      res.status(201).json(mapProduct(result.rows[0]));
    } catch (err: unknown) {
      if (err && typeof err === "object" && "code" in err && err.code === "23505") {
        sendError(res, 409, "A product with this SKU already exists.");
        return;
      }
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