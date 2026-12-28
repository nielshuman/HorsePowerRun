import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate as runMigrations } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import pg from "pg";

/** Any Postgres: the tests use another driver than the server. */
export type Db = PgDatabase<PgQueryResultHKT>;

export const migrationsFolder = fileURLToPath(new URL("../migrations", import.meta.url));

/** Connect, and run the migrations this database has not had yet. */
export async function connect(connectionString: string): Promise<Db> {
  const pool = new pg.Pool({ connectionString });
  // Without a listener, a dropped idle connection would stop the whole process
  pool.on("error", (error) => console.error("Database connection lost:", error.message));

  const db = drizzle(pool);
  await runMigrations(db, { migrationsFolder });
  return db;
}
