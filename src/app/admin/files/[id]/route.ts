import { currentSession } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { loadFile } from "@/server/storage";

/** An uploaded file (the original Word file of a draft), for the supervisor only. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const db = getDb();
  const s = await currentSession(db);
  if (!s || !s.session.mfa) return new Response("Unauthorized", { status: 401 });
  const f = await loadFile(db, (await params).id);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.bytes), {
    headers: { "Content-Type": f.row.mime, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.row.name)}`, "Cache-Control": "no-store" },
  });
}
