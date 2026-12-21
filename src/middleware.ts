/**
 * Public pages: give each phone an anonymous device cookie (for one rating per meal per day),
 * and remember the language or city picked through ?lang= / ?site= links.
 */
import { NextResponse, type NextRequest } from "next/server";

const YEAR = 365 * 24 * 3600;

export function middleware(req: NextRequest) {
  const set: Array<[string, string, number]> = [];
  if (!req.cookies.get("meal_d")) set.push(["meal_d", crypto.randomUUID(), YEAR]);
  const lang = req.nextUrl.searchParams.get("lang");
  if (lang && /^[a-z]{2,3}(-[A-Za-z]{2,8})?$/.test(lang)) set.push(["meal_lang", lang, YEAR]);
  const site = req.nextUrl.searchParams.get("site");
  if (site === "makkah" || site === "madinah") set.push(["meal_site", site, 60 * 24 * 3600]);
  for (const [k, v] of set) req.cookies.set(k, v);
  const res = NextResponse.next({ request: req });
  const secure = process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1";
  for (const [k, v, age] of set) res.cookies.set(k, v, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: age });
  return res;
}

export const config = {
  matcher: ["/((?!admin|_next|p/|favicon|brand|robots).*)"],
};
