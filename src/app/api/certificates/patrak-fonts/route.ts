import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { cleanPatrakFonts, resolvePatrakFonts } from "@/lib/certificates/patrak-fonts";

async function settingsFor(schoolId: string, schoolName: string) {
  const existing = await prisma.schoolSettings.findUnique({ where: { schoolId } });
  if (existing) return existing;
  return prisma.schoolSettings.create({
    data: { schoolId, schoolName: schoolName || "My School" },
  });
}

function codeMatches(expected: string | null | undefined, typed: unknown) {
  const a = String(expected || "").trim().toLowerCase();
  const b = String(typed || "").trim().toLowerCase();
  return Boolean(a) && a === b;
}

export async function GET() {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk", "teacher"]);
    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { code: true, name: true },
    });
    const settings = await settingsFor(session.schoolId, session.schoolName || school?.name || "");
    return NextResponse.json({
      fonts: resolvePatrakFonts(settings.patrakFontJson),
      saved: cleanPatrakFonts(settings.patrakFontJson),
      schoolCode: school?.code || "",
      schoolName: school?.name || session.schoolName || "",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return NextResponse.json({ error: "Failed to load patrak fonts" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk", "teacher"]);
    const body = (await request.json()) as { fonts?: unknown; schoolCode?: unknown };
    const school = await prisma.school.findUnique({
      where: { id: session.schoolId },
      select: { code: true, name: true },
    });
    if (!codeMatches(school?.code, body.schoolCode)) {
      return NextResponse.json(
        { error: "Enter the correct school code to save font settings" },
        { status: 403 },
      );
    }

    const fonts = cleanPatrakFonts(body.fonts);
    await settingsFor(session.schoolId, session.schoolName || school?.name || "");
    await prisma.schoolSettings.update({
      where: { schoolId: session.schoolId },
      data: { patrakFontJson: fonts },
    });
    return NextResponse.json({
      fonts: resolvePatrakFonts(fonts),
      saved: fonts,
      schoolCode: school?.code || "",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return NextResponse.json({ error: "Failed to save patrak fonts" }, { status: 500 });
  }
}
