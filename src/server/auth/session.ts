/**
 * Admin sessions: email + password, then an authenticator app code (TOTP) — mandatory.
 * The cookie holds a random token; the database keeps only its SHA-256.
 */
import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, lt } from "drizzle-orm";
import { getDb, type Db } from "../db";
import { admins, sessions } from "../db/schema";
import { secret } from "../secrets";

const COOKIE = "meal_admin";
const SETUP_COOKIE = "meal_totp_setup";
export const SESSION_HOURS = 12;
const secure = () => process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createSession(db: Db, adminId: string, mfa: boolean) {
  const token = randomBytes(32).toString("base64url");
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  await db.insert(sessions).values({ id: sha(token), adminId, mfa, expiresAt: new Date(Date.now() + SESSION_HOURS * 3600_000) });
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/admin", maxAge: SESSION_HOURS * 3600 });
}

export async function endSession(db: Db) {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, sha(token)));
  jar.delete({ name: COOKIE, path: "/admin" });
}

export async function currentSession(db: Db = getDb()) {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ session: sessions, admin: admins })
    .from(sessions)
    .innerJoin(admins, eq(admins.id, sessions.adminId))
    .where(and(eq(sessions.id, sha(token)), gt(sessions.expiresAt, new Date())));
  if (!row || !row.admin.active) return null;
  return row;
}

/** The signed-in admin (password and authenticator code), or a redirect to the login page. */
export async function requireAdmin() {
  const s = await currentSession();
  if (!s) redirect("/admin/login");
  if (!s.session.mfa) redirect("/admin/login/totp");
  return s.admin;
}

/** Server actions also check the request came from this site (in addition to Next's own check). */
export async function sameOrigin(): Promise<boolean> {
  const h = await headers();
  const origin = h.get("origin");
  if (!origin) return true;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/* ---- Authenticator enrolment: the new secret waits in a signed short-lived cookie. ---- */

const sign = (v: string) => createHmac("sha256", secret()).update(`totp-setup\u0000${v}`).digest("base64url");

export async function setPendingSecret(adminId: string, base32: string) {
  const v = `${adminId}.${base32}.${Date.now() + 15 * 60_000}`;
  (await cookies()).set(SETUP_COOKIE, `${v}.${sign(v)}`, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/admin", maxAge: 900 });
}

export async function pendingSecret(adminId: string): Promise<string | null> {
  const raw = (await cookies()).get(SETUP_COOKIE)?.value;
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  const [id, base32, exp, mac] = parts as [string, string, string, string];
  const v = `${id}.${base32}.${exp}`;
  const good = Buffer.from(sign(v));
  if (good.length !== Buffer.from(mac).length || !timingSafeEqual(good, Buffer.from(mac))) return null;
  if (id !== adminId || Number(exp) < Date.now()) return null;
  return base32;
}

export async function clearPendingSecret() {
  (await cookies()).delete({ name: SETUP_COOKIE, path: "/admin" });
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  // Behind the reverse proxy (Caddy/Nginx) the last hop it appends is the client.
  const xff = h.get("x-forwarded-for");
  if (xff) return xff.split(",").map((s) => s.trim()).filter(Boolean).at(-1) ?? "0.0.0.0";
  return h.get("x-real-ip") ?? "0.0.0.0";
}
