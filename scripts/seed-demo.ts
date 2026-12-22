/**
 * Demo data for trying the page locally (never in production): the six specification files
 * published with SAMPLE allergen answers, Ramadan set so that today is day 5, and a demo admin.
 *   ADMIN_PASSWORD=... npm run seed:demo
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "../src/server/db";
import { runMigrations } from "../src/server/db/migrate";
import { admins, contents } from "../src/server/db/schema";
import { hashPassword } from "../src/server/auth/password";
import { ALLERGENS, MEALS } from "../src/server/catalog";
import { dataOf, draftFromWord, publish, updateDraft } from "../src/server/content";
import { DEFAULT_SETTINGS, saveSettings } from "../src/server/settings";

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.DEMO_MODE !== "1") throw new Error("demo data is not for production");
  await runMigrations();
  const db = getDb();
  const email = "demo@example.com";
  let [a] = await db.select().from(admins).where(eq(admins.email, email));
  if (!a) [a] = await db.insert(admins).values({ email, name: "مشرف تجريبي", passwordHash: await hashPassword(process.env.ADMIN_PASSWORD ?? "demo-password-123") }).returning();
  const start = new Date(Date.now() - 4 * 86_400_000 + 3 * 3600_000).toISOString().slice(0, 10);
  await saveSettings(db, { ...DEFAULT_SETTINGS, ramadanStart: start });
  // SAMPLE answers for the demo only: bread and pastry with gluten, dairy items with milk.
  const sample: Record<string, string[]> = { gluten: ["خبز", "بر", "فتوت", "كيك", "إشريك", "كروسان", "معجنات", "سمبوسة", "كعك", "بسكويت", "فطيرة", "شعيرية", "برغل"], milk: ["لبن", "حليب", "جبن", "زبادي", "قشطة"] };
  for (const m of MEALS) {
    const exists = await db.select().from(contents).where(eq(contents.mealKey, m.key));
    if (exists.some((c) => c.status === "published")) continue;
    const d = await draftFromWord(db, a!.id, `${m.key}.docx`, new Uint8Array(readFileSync(path.join(process.cwd(), "templates", `مواصفة-${m.key}.docx`))));
    const text = d.components.map((c) => c.name).join(" ");
    const allergens = Object.fromEntries(ALLERGENS.map((x) => [x.key, { contains: (sample[x.key] ?? []).some((w) => text.includes(w)), traces: x.key === "sesame" }]));
    await updateDraft(db, a!.id, d.id, { ...dataOf(d), allergens });
    await publish(db, a!.id, d.id);
  }
  console.log(`demo ready: Ramadan starts ${start} (today is day 5); admin ${email}`);
  await closeDb();
}

main().catch(async (e) => {
  console.error(e);
  await closeDb();
  process.exit(1);
});
