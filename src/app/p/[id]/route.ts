import { getDb } from "@/server/db";
import { isPhotoFile } from "@/server/content";
import { loadFile } from "@/server/storage";

/** Meal photos (only files attached to a meal photo are served). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  if (!(await isPhotoFile(db, id))) return new Response("Not found", { status: 404 });
  const f = await loadFile(db, id);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.bytes), {
    headers: { "Content-Type": f.row.mime, "Cache-Control": "public, max-age=86400, immutable", "X-Content-Type-Options": "nosniff" },
  });
}
