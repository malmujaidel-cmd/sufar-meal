/**
 * Time-based one-time passwords (RFC 6238) for mandatory admin MFA (NFR-SEC-03).
 * Compatible with standard authenticator apps (SHA-1, 30-second step, 6 digits).
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.replace(/[\s=-]/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error("Invalid base32 character");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function hotp(secret: Buffer, counter: bigint, digits = 6, algorithm: "sha1" | "sha256" | "sha512" = "sha1"): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(counter);
  const mac = createHmac(algorithm, secret).update(msg).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const bin =
    ((mac[offset]! & 0x7f) << 24) | (mac[offset + 1]! << 16) | (mac[offset + 2]! << 8) | mac[offset + 3]!;
  return String(bin % 10 ** digits).padStart(digits, "0");
}

export function totpAt(secretBase32: string, at: Date, opts: { step?: number; digits?: number } = {}): string {
  const step = opts.step ?? 30;
  const counter = BigInt(Math.floor(at.getTime() / 1000 / step));
  return hotp(base32Decode(secretBase32), counter, opts.digits ?? 6);
}

/**
 * Verify a code allowing one step of clock drift either way. Returns the matched time
 * step so the caller can refuse a code that was already used (replay protection).
 */
export function verifyTotp(
  secretBase32: string,
  code: string,
  now: Date,
  lastUsedStep: number | null = null,
): { ok: true; step: number } | { ok: false } {
  const clean = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return { ok: false };
  const current = Math.floor(now.getTime() / 1000 / 30);
  for (const drift of [0, -1, 1]) {
    const step = current + drift;
    if (lastUsedStep !== null && step <= lastUsedStep) continue;
    const expected = hotp(base32Decode(secretBase32), BigInt(step));
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) return { ok: true, step };
  }
  return { ok: false };
}

export function otpauthUri(secretBase32: string, accountEmail: string, issuer = "صفحة الوجبة m.sufar.org"): string {
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}
