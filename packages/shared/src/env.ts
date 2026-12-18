import { z } from "zod";

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(
      `Missing required environment variable: ${name}. Copy .env.example to .env and set it.`
    );
  }
  return value;
}

export function optionalEnv(name: string, fallback: string): string {
  const value = process.env[name];
  return value && value.trim() !== "" ? value : fallback;
}

export function parsePort(envName: string, defaultPort: number): number {
  const raw = process.env[envName];
  if (!raw) return defaultPort;
  const port = Number.parseInt(raw, 10);
  if (!Number.isFinite(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid ${envName}: must be a port between 1 and 65535`);
  }
  return port;
}

const databaseUrlSchema = z.string().url().or(z.string().startsWith("postgresql://"));

export function getDatabaseUrl(): string {
  const url = requireEnv("DATABASE_URL");
  const parsed = databaseUrlSchema.safeParse(url);
  if (!parsed.success) {
    throw new Error(
      "DATABASE_URL is invalid. Expected a PostgreSQL connection string (e.g. postgresql://user:pass@host:5432/db)."
    );
  }
  return url;
}

export function getJwtSecret(): string {
  return requireEnv("JWT_SECRET");
}

/** Shared secret for trusted service-to-service calls (e.g. order → notify). */
export function getInternalServiceSecret(): string {
  return requireEnv("INTERNAL_SERVICE_SECRET");
}

export function getServiceBasePath(): string {
  const base = optionalEnv("SERVICE_BASE_PATH", "");
  if (!base) return "";
  return base.startsWith("/") ? base.replace(/\/$/, "") : `/${base.replace(/\/$/, "")}`;
}