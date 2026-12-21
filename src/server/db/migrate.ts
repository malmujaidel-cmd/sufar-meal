/** Apply pending migrations: `npm run db:migrate` (uses DATABASE_URL). */
import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, getDb } from "./index";

export async function runMigrations(): Promise<void> {
  await migrate(getDb(), { migrationsFolder: path.join(process.cwd(), "src/server/db/migrations") });
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join("db", "migrate.ts"))) {
  runMigrations()
    .then(() => console.log("migrations applied"))
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(closeDb);
}
