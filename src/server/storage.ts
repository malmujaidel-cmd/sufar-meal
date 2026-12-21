/**
 * Files on disk (STORAGE_DIR, a Docker volume in production): uploaded Word files and meal
 * photos. Each file is checked by its first bytes, not by its name.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import type { DbOrTx } from "./db";
import { files } from "./db/schema";

export const storageDir = () => process.env.STORAGE_DIR ?? path.join(process.cwd(), "data", "files");

export const LIMITS = { word: 10 * 1024 * 1024, photo: 5 * 1024 * 1024 };

export function kindOf(bytes: Uint8Array): "docx" | "jpeg" | "png" | "webp" | null {
  const b = bytes;
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return "docx";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  return null;
}

const MIME = { docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

export class FileProblem extends Error {}

export async function saveFile(db: DbOrTx, name: string, bytes: Uint8Array, expect: "word" | "photo") {
  if (!bytes.length) throw new FileProblem("الملف فارغ.");
  if (bytes.length > LIMITS[expect]) throw new FileProblem(`حجم الملف أكبر من ${LIMITS[expect] / 1024 / 1024} ميجابايت.`);
  const kind = kindOf(bytes);
  if (expect === "word" && kind !== "docx") throw new FileProblem("ارفع ملف Word بصيغة ‎.docx‎.");
  if (expect === "photo" && !(kind === "jpeg" || kind === "png" || kind === "webp")) throw new FileProblem("ارفع صورة JPG أو PNG أو WebP.");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const rel = `${sha256.slice(0, 2)}/${sha256}`;
  const full = path.join(storageDir(), rel);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, bytes);
  const [row] = await db
    .insert(files)
    .values({ name: name.slice(0, 200) || "file", mime: MIME[kind!], size: bytes.length, sha256, path: rel })
    .returning();
  return row!;
}

export async function loadFile(db: DbOrTx, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select().from(files).where(eq(files.id, id));
  if (!row) return null;
  const bytes = await readFile(path.join(storageDir(), row.path));
  return { row, bytes };
}
