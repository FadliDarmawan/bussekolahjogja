import { NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { currentUser } from "../../../../lib/auth.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const MAX = 4 * 1024 * 1024;

export async function POST(req) {
  if (!(await currentUser())) return NextResponse.json({ error: "Tidak diizinkan" }, { status: 401 });
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!file || typeof file === "string") return NextResponse.json({ error: "Berkas tidak ada" }, { status: 400 });
  const ext = TYPES[file.type];
  if (!ext) return NextResponse.json({ error: "Hanya PNG, JPG, atau WebP" }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ error: "Ukuran maksimal 4 MB" }, { status: 400 });
  const name = `pengumuman/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`; // nama ditentukan server, bukan dari pengguna

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(name, file, { access: "public", addRandomSuffix: false });
    return NextResponse.json({ url: blob.url });
  }
  if (process.env.NODE_ENV !== "production") { // pengembangan lokal saja
    const dest = path.join(process.cwd(), "public", "uploads", path.basename(name));
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, Buffer.from(await file.arrayBuffer()));
    return NextResponse.json({ url: `/uploads/${path.basename(name)}` });
  }
  return NextResponse.json({ error: "Penyimpanan gambar belum disiapkan (BLOB_READ_WRITE_TOKEN). Tempel URL gambar secara manual." }, { status: 501 });
}
