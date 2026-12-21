"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getDb } from "@/server/db";
import { processComments, RatingProblem, submitRating } from "@/server/ratings";
import { clientIp } from "@/server/auth/session";

const YEAR = 365 * 24 * 3600;
const secure = () => process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1";

/** The rating form (works without JavaScript). */
export async function rate(form: FormData) {
  const nRaw = String(form.get("n") ?? "");
  const supplier = /^[1-8]$/.test(nRaw) ? Number(nRaw) : null;
  const base = supplier === null ? "/" : `/${supplier}`;
  const meal = String(form.get("meal") ?? "");
  const back = (q: string) => `${base}?meal=${encodeURIComponent(meal)}&${q}#rate`;
  const jar = await cookies();
  let deviceId = jar.get("meal_d")?.value;
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    jar.set("meal_d", deviceId, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/", maxAge: YEAR });
  }
  const site = String(form.get("site") ?? "");
  let outcome = "done=1";
  try {
    const db = getDb();
    const { needsProcessing } = await submitRating(db, {
      mealKey: meal,
      site,
      supplier,
      stars: Number(form.get("stars")),
      tags: form.getAll("tags").map(String),
      comment: String(form.get("comment") ?? "").slice(0, 2000),
      lang: String(form.get("lang") ?? "ar"),
      deviceId,
      ip: await clientIp(),
    });
    jar.set("meal_site", site, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/", maxAge: 60 * 24 * 3600 });
    if (needsProcessing)
      after(async () => {
        try {
          await processComments(getDb(), 10);
        } catch (e) {
          console.error("comment processing failed:", (e as Error).message);
        }
      });
  } catch (e) {
    if (!(e instanceof RatingProblem)) throw e;
    outcome = `err=${e.message === "limit" || e.message === "closed" ? e.message : "input"}`;
  }
  redirect(back(outcome));
}
