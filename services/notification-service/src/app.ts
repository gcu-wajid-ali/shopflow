import express from "express";
import {
  getDatabaseUrl,
  getPool,
  getServiceBasePath,
  notifyBodySchema,
  requireAuth,
  requireInternalSecret,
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

function mapNotification(row: {
  id: string;
  user_id: string;
  order_id: string | null;
  message: string;
  channel: string;
  created_at: Date;
}) {
  return {
    id: row.id,
    userId: row.user_id,
    orderId: row.order_id,
    message: row.message,
    channel: row.channel,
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
    res.json({ status: "ok", service: "notification-service" });
  });

  app.post(
    ["/notify", "/"],
    requireInternalSecret(),
    validateBody(notifyBodySchema),
    async (req, res, next) => {
    try {
      await ensureReady();
      const { userId, orderId, message, channel } = req.body;
      const pool = getPool(getDatabaseUrl());
      const result = await pool.query(
        `INSERT INTO notify.notifications (user_id, order_id, message, channel)
         VALUES ($1, $2, $3, $4)
         RETURNING id, user_id, order_id, message, channel, created_at`,
        [userId, orderId, message, channel]
      );
      console.log(`[notification-service] Queued ${channel} notification for user ${userId}`);
      res.status(201).json(mapNotification(result.rows[0]));
    } catch (err) {
      next(err);
    }
  },
  );

  app.get("/notifications", requireAuth(), async (req: AuthenticatedRequest, res, next) => {
    try {
      await ensureReady();
      const pool = getPool(getDatabaseUrl());
      const result = await pool.query(
        `SELECT id, user_id, order_id, message, channel, created_at
         FROM notify.notifications
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [req.user!.sub]
      );
      res.json({ notifications: result.rows.map(mapNotification) });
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