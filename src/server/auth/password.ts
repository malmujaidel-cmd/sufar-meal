/**
 * Password hashing (NFR-SEC-04).
 *
 * scrypt from Node's standard library: memory-hard and in the same class as Argon2
 * and bcrypt named in the specification. The stored string carries its algorithm and
 * parameters, so the cost can be raised or the algorithm replaced later without
 * invalidating existing passwords (rehash on next successful login).
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

function scrypt(password: string, salt: Buffer, keylen: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

const PARAMS = { N: 2 ** 15, r: 8, p: 1 } as const;
const KEY_LEN = 32;
const MAXMEM = 64 * 1024 * 1024;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize("NFKC"), salt, KEY_LEN, { ...PARAMS, maxmem: MAXMEM });
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, saltB64, keyB64] = parts as [string, string, string, string, string, string];
  const expected = Buffer.from(keyB64, "base64url");
  const key = await scrypt(password.normalize("NFKC"), Buffer.from(saltB64, "base64url"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: MAXMEM,
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

export function needsRehash(stored: string): boolean {
  const parts = stored.split("$");
  return parts[0] !== "scrypt" || Number(parts[1]) < PARAMS.N;
}

/** Password rules. Returns Arabic messages for each unmet rule; empty means accepted. */
export function passwordProblems(password: string, context: { email?: string; minLength?: number } = {}): string[] {
  const problems: string[] = [];
  // Section 24.6: the minimum length is a platform setting.
  const min = context.minLength ?? 10;
  if (password.length < min) problems.push(`يجب ألا تقل كلمة المرور عن ${min} أحرف.`);
  if (password.length > 128) problems.push("يجب ألا تزيد كلمة المرور عن 128 حرفًا.");
  if (!/\p{L}/u.test(password)) problems.push("يجب أن تحتوي كلمة المرور على حرف واحد على الأقل.");
  if (!/\p{Nd}/u.test(password)) problems.push("يجب أن تحتوي كلمة المرور على رقم واحد على الأقل.");
  const local = context.email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && password.toLowerCase().includes(local)) {
    problems.push("لا تستخدم جزءًا من بريدك الإلكتروني في كلمة المرور.");
  }
  return problems;
}
