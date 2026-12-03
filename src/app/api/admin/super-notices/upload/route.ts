import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import sharp from "sharp";
import { requireAuth, AuthError } from "@/lib/auth";
import { projectPath } from "@/lib/project-path";

export const dynamic = "force-dynamic";

const IMAGE_MIME = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]);
const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    await requireAuth(["super_admin"]);

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) return NextResponse.json({ error: "File required" }, { status: 400 });
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "ઈમેજ વધુમાં વધુ 8MB / Image max 8MB" }, { status: 400 });
    }
    const mime = (file.type || "").toLowerCase();
    if (mime && !IMAGE_MIME.has(mime)) {
      return NextResponse.json(
        { error: "ફક્ત PNG / JPG / WEBP ઈમેજ ચાલશે" },
        { status: 400 },
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    if (!bytes.length) return NextResponse.json({ error: "Empty file" }, { status: 400 });

    let buffer: Buffer;
    try {
      buffer = await sharp(bytes)
        .rotate()
        .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 86 })
        .toBuffer();
    } catch {
      return NextResponse.json(
        { error: "ઈમેજ પ્રોસેસ થઈ શકી નથી. સાદી PNG/JPG વાપરો." },
        { status: 400 },
      );
    }

    const filename = `notice-${Date.now()}-${randomBytes(4).toString("hex")}.webp`;
    const dir = path.join(projectPath("uploads"), "super-notices");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, filename), buffer);

    return NextResponse.json({ imageUrl: `/api/uploads/super-notices/${filename}` });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[super-notices upload]", e);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
