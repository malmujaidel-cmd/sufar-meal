/**
 * Creates (or resets the password of) a supervisor account:
 *   npm run create-admin -- email@example.com "الاسم"
 * The password is read from ADMIN_PASSWORD or generated and printed once. The authenticator app
 * is set up at the first sign-in. --reset-totp clears it so it can be set up again.
 */
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "../src/server/db";
import { admins } from "../src/server/db/schema";
import { hashPassword, passwordProblems } from "../src/server/auth/password";
import { audit } from "../src/server/audit";

async function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const resetTotp = process.argv.includes("--reset-totp");
  const [emailRaw, name = "مشرف المنصة"] = args;
  const email = (emailRaw ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("usage: npm run create-admin -- email@example.com \"الاسم\" [--reset-totp]");
  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD ?? randomBytes(12).toString("base64url");
  const problems = passwordProblems(password, { email });
  if (problems.length) throw new Error(problems.join(" "));
  const db = getDb();
  const passwordHash = await hashPassword(password);
  const [cur] = await db.select().from(admins).where(eq(admins.email, email));
  if (cur) {
    await db.update(admins).set({ passwordHash, name, active: true, ...(resetTotp ? { totpSecret: null, totpLastStep: null } : {}) }).where(eq(admins.id, cur.id));
    await audit(db, cur.id, "admin.password_changed", { by: "script", resetTotp });
    console.log(`updated ${email}`);
  } else {
    const [row] = await db.insert(admins).values({ email, name, passwordHash }).returning();
    await audit(db, row!.id, "admin.created", { email, by: "script" });
    console.log(`created ${email}`);
  }
  if (generated) console.log(`password (shown once): ${password}`);
  await closeDb();
}

main().catch(async (e) => {
  console.error((e as Error).message);
  await closeDb();
  process.exit(1);
});
