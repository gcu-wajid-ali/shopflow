import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { seedProductsIfEmpty } from "./seed.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

export async function runMigrations(pool: pg.Pool): Promise<void> {
  const sql = readFileSync(join(__dirname, "migrate.sql"), "utf8");
  await pool.query(sql);
  await seedProductsIfEmpty(pool);
  console.log("[catalog-service] Schema migrations applied (catalog).");
}