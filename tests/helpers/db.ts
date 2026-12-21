/** A clean test database (meal_test) for each test file: schema dropped and migrated again. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL ??= "postgres://meal:meal@localhost:5432/meal_test";
process.env.AI_PROVIDER = "dev";
process.env.STORAGE_DIR = mkdtempSync(path.join(tmpdir(), "meal-files-"));

export async function freshDb() {
  const { getDb } = await import("../../src/server/db");
  const { runMigrations } = await import("../../src/server/db/migrate");
  const db = getDb();
  await db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
  await db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
  await db.execute(sql`CREATE SCHEMA public`);
  await runMigrations();
  const { resetLimits } = await import("../../src/server/rate-limit");
  resetLimits();
  const { bumpTranslations } = await import("../../src/server/i18n");
  bumpTranslations();
  return db;
}

export async function admin(db: Awaited<ReturnType<typeof freshDb>>) {
  const { admins } = await import("../../src/server/db/schema");
  const [row] = await db.insert(admins).values({ email: "admin@example.com", name: "المشرف", passwordHash: "x" }).returning();
  return row!;
}

export async function close() {
  const { closeDb } = await import("../../src/server/db");
  await closeDb();
}
