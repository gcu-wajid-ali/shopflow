import express from "express";
import bcrypt from "bcryptjs";
import {
  getDatabaseUrl,
  getJwtSecret,
  getPool,
  getServiceBasePath,
  verifyDatabaseConnection,
  loginBodySchema,
  registerBodySchema,
  requireAuth,
  sendError,
  signToken,
  validateBody,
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
    res.json({ status: "ok", service: "auth-service" });
  });

  app.post("/register", validateBody(registerBodySchema), async (req, res, next) => {
    try {
      await ensureReady();
      const { email, password, fullName } = req.body;
      const pool = getPool(getDatabaseUrl());
      const passwordHash = await bcrypt.hash(password, 12);
      const result = await pool.query<{
        id: string;
        email: string;
        full_name: string | null;
        created_at: Date;
      }>(
        `INSERT INTO auth.users (email, password_hash, full_name)
         VALUES ($1, $2, $3)
         RETURNING id, email, full_name, created_at`,
        [email.toLowerCase(), passwordHash, fullName ?? null]
      );
      const user = result.rows[0];
      const token = signToken(getJwtSecret(), { sub: user.id, email: user.email });
      res.status(201).json({
        token,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          createdAt: user.created_at.toISOString(),
        },
      });
    } catch (err: unknown) {
      if (err && typeof err === "object" && "code" in err && err.code === "23505") {
        sendError(res, 409, "An account with this email already exists.");
        return;
      }
      next(err);
    }
  });

  app.post("/login", validateBody(loginBodySchema), async (req, res, next) => {
    try {
      await ensureReady();
      const { email, password } = req.body;
      const pool = getPool(getDatabaseUrl());
      const result = await pool.query<{
        id: string;
        email: string;
        password_hash: string;
        full_name: string | null;
        created_at: Date;
      }>(`SELECT id, email, password_hash, full_name, created_at FROM auth.users WHERE email = $1`, [
        email.toLowerCase(),
      ]);
      if (result.rowCount === 0) {
        sendError(res, 401, "Invalid email or password.");
        return;
      }
      const user = result.rows[0];
      const ok = await bcrypt.compare(password, user.password_hash);
      if (!ok) {
        sendError(res, 401, "Invalid email or password.");
        return;
      }
      const token = signToken(getJwtSecret(), { sub: user.id, email: user.email });
      res.json({
        token,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          createdAt: user.created_at.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/me", requireAuth(), async (req: AuthenticatedRequest, res, next) => {
    try {
      await ensureReady();
      const pool = getPool(getDatabaseUrl());
      const result = await pool.query<{
        id: string;
        email: string;
        full_name: string | null;
        created_at: Date;
      }>(`SELECT id, email, full_name, created_at FROM auth.users WHERE id = $1`, [req.user!.sub]);
      if (result.rowCount === 0) {
        sendError(res, 404, "User not found.");
        return;
      }
      const user = result.rows[0];
      res.json({
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        createdAt: user.created_at.toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  app.use((_req, res) => {
    sendError(res, 404, "Not found");
  });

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