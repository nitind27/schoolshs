import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { requireSchoolFeature } from "@/lib/school-feature-access";
import { cleanLcDraftPayload } from "@/lib/certificates/lc-draft";

let tableEnsured = false;

async function ensureLcDraftTable() {
  if (tableEnsured) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS \`studentlcdraft\` (
      \`id\` VARCHAR(191) NOT NULL,
      \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      \`schoolId\` VARCHAR(191) NOT NULL,
      \`studentId\` VARCHAR(191) NOT NULL,
      \`extraJson\` JSON NULL,
      \`printJson\` JSON NULL,
      \`fieldsJson\` JSON NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE INDEX \`studentlcdraft_studentId_key\`(\`studentId\`),
      UNIQUE INDEX \`studentlcdraft_schoolId_studentId_key\`(\`schoolId\`, \`studentId\`),
      INDEX \`studentlcdraft_schoolId_idx\`(\`schoolId\`)
    ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  `);
  tableEnsured = true;
}

function isMissingTableError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("doesn't exist") || msg.includes("ER_NO_SUCH_TABLE") || msg.includes("P2021");
}

async function withLcDraftTable<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isMissingTableError(error)) {
      await ensureLcDraftTable();
      return await fn();
    }
    throw error;
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk"]);
    await requireSchoolFeature(session.schoolId, "certificates");

    const studentId = (new URL(request.url).searchParams.get("studentId") || "").trim();
    if (!studentId) {
      return NextResponse.json({ error: "studentId is required" }, { status: 400 });
    }

    const student = await prisma.student.findFirst({
      where: { id: studentId, schoolId: session.schoolId },
      select: { id: true },
    });
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const row = await withLcDraftTable(() =>
      prisma.studentLcDraft.findFirst({
        where: { schoolId: session.schoolId, studentId },
      }),
    );

    if (!row) {
      return NextResponse.json({ draft: null });
    }

    const cleaned = cleanLcDraftPayload({
      extra: row.extraJson,
      print: row.printJson,
      fields: row.fieldsJson,
    });

    return NextResponse.json({
      draft: {
        ...cleaned,
        updatedAt: row.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/certificates/lc-draft failed:", error);
    return NextResponse.json({ error: "Failed to load LC draft" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk"]);
    await requireSchoolFeature(session.schoolId, "certificates");

    const body = (await request.json()) as {
      studentId?: unknown;
      extra?: unknown;
      print?: unknown;
      fields?: unknown;
    };
    const studentId = typeof body.studentId === "string" ? body.studentId.trim() : "";
    if (!studentId) {
      return NextResponse.json({ error: "studentId is required" }, { status: 400 });
    }

    const student = await prisma.student.findFirst({
      where: { id: studentId, schoolId: session.schoolId },
      select: { id: true },
    });
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const cleaned = cleanLcDraftPayload({
      extra: body.extra,
      print: body.print,
      fields: body.fields,
    });

    const saved = await withLcDraftTable(() =>
      prisma.studentLcDraft.upsert({
        where: { studentId },
        create: {
          schoolId: session.schoolId,
          studentId,
          extraJson: cleaned.extra,
          printJson: cleaned.print,
          fieldsJson: cleaned.fields,
        },
        update: {
          schoolId: session.schoolId,
          extraJson: cleaned.extra,
          printJson: cleaned.print,
          fieldsJson: cleaned.fields,
        },
      }),
    );

    return NextResponse.json({
      ok: true,
      draft: {
        ...cleaned,
        updatedAt: saved.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("PUT /api/certificates/lc-draft failed:", error);
    return NextResponse.json({ error: "Failed to auto-save LC draft" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin", "clerk"]);
    await requireSchoolFeature(session.schoolId, "certificates");

    const studentId = (new URL(request.url).searchParams.get("studentId") || "").trim();
    if (!studentId) {
      return NextResponse.json({ error: "studentId is required" }, { status: 400 });
    }

    await withLcDraftTable(() =>
      prisma.studentLcDraft.deleteMany({
        where: { schoolId: session.schoolId, studentId },
      }),
    );

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("DELETE /api/certificates/lc-draft failed:", error);
    return NextResponse.json({ error: "Failed to reset LC draft" }, { status: 500 });
  }
}
