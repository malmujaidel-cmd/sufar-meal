import { createHmac } from "node:crypto";

/** The key for hashing devices and addresses and signing short-lived cookies. */
export function secret(): string {
  const s = process.env.MEAL_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("MEAL_SECRET (32+ characters) must be set");
  return "development-only-secret-not-for-production-use";
}

export const keyedHash = (purpose: string, value: string) => createHmac("sha256", secret()).update(`${purpose}\u0000${value}`).digest("hex");
