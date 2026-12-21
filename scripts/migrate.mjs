// Applies pending migrations at container start (plain JS: no TypeScript runtime needed).
import path from "node:path";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await migrate(drizzle(pool), { migrationsFolder: path.join(process.cwd(), "src/server/db/migrations") });
  console.log("migrations applied");
} finally {
  await pool.end();
}
