import pg from "pg";

const { Pool } = pg;

let pool: pg.Pool | null = null;

export function getPool(connectionString: string): pg.Pool {
  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    pool.on("error", (err) => {
      console.error("Unexpected Postgres pool error:", err.message);
    });
  }
  return pool;
}

export async function verifyDatabaseConnection(poolInstance: pg.Pool): Promise<void> {
  try {
    await poolInstance.query("SELECT 1");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Cannot reach PostgreSQL. Check DATABASE_URL and that the database is running.\n` +
        `Detail: ${message}`
    );
  }
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}