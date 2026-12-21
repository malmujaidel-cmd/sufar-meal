import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { currentSession } from "@/server/auth/session";

/** The Word templates (for the supervisor to fill in or send). */
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const s = await currentSession();
  if (!s || !s.session.mfa) return new Response("Unauthorized", { status: 401 });
  const name = decodeURIComponent((await params).name);
  const dir = path.join(process.cwd(), "templates");
  const list = await readdir(dir).catch(() => [] as string[]);
  if (!list.includes(name) || !name.endsWith(".docx")) return new Response("Not found", { status: 404 });
  const bytes = await readFile(path.join(dir, name));
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
