import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";

const __dirname = dirname(fileURLToPath(import.meta.url));

export async function runMigrations(pool: pg.Pool): Promise<void> {
  const sql = readFileSync(join(__dirname, "migrate.sql"), "utf8");
  await pool.query(sql);
  console.log("[auth-service] Schema migrations applied (auth).");
}