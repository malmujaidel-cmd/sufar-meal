import { getDb } from "@/server/db";
import { currentSession } from "@/server/auth/session";
import { exportRatings } from "@/server/ratings";
import { audit } from "@/server/audit";
import { filterFrom } from "../../filters";

export async function GET(req: Request) {
  const db = getDb();
  const s = await currentSession(db);
  if (!s || !s.session.mfa) return new Response("Unauthorized", { status: 401 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = filterFrom(sp);
  const buf = await exportRatings(db, f);
  await audit(db, s.admin.id, "ratings.exported", { filter: f });
  const name = `ratings-${new Date().toISOString().slice(0, 10)}.xlsx`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
