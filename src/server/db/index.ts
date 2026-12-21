import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
/** A transaction handle has the same query API as the database. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

const globalForDb = globalThis as unknown as { __mealPool?: Pool; __mealDb?: Db };

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (url) return url;
  if (process.env.NODE_ENV === "production") throw new Error("DATABASE_URL must be set");
  return "postgres://meal:meal@localhost:5432/meal";
}

export function getDb(): Db {
  if (!globalForDb.__mealDb) {
    const pool = new Pool({ connectionString: databaseUrl(), max: 10 });
    globalForDb.__mealPool = pool;
    globalForDb.__mealDb = drizzle(pool, { schema });
  }
  return globalForDb.__mealDb;
}

export async function closeDb(): Promise<void> {
  await globalForDb.__mealPool?.end();
  globalForDb.__mealPool = undefined;
  globalForDb.__mealDb = undefined;
}

export { schema };
