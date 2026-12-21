import QRCode from "qrcode";
import { currentSession } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { getSettings } from "@/server/settings";
import { codeUrl } from "./url";

/** QR codes: 0 = the general code, 1–8 = supplier codes (error correction Q). */
export async function GET(req: Request, { params }: { params: Promise<{ n: string }> }) {
  const db = getDb();
  const s = await currentSession(db);
  if (!s || !s.session.mfa) return new Response("Unauthorized", { status: 401 });
  const { n } = await params;
  if (!/^[0-8]$/.test(n)) return new Response("Not found", { status: 404 });
  const url = codeUrl((await getSettings(db)).baseUrl, Number(n));
  const download = new URL(req.url).searchParams.get("download");
  const name = n === "0" ? "meal-general" : `meal-supplier-${n}`;
  if (download === "png") {
    const png = await QRCode.toBuffer(url, { errorCorrectionLevel: "Q", margin: 4, width: 1200 });
    return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Content-Disposition": `attachment; filename="${name}.png"`, "Cache-Control": "no-store" } });
  }
  const svg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "Q", margin: 4 });
  return new Response(svg, {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "no-store", ...(download === "svg" ? { "Content-Disposition": `attachment; filename="${name}.svg"` } : {}) },
  });
}
