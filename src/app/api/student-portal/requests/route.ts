import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireStudentAuth } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import {
  createStudentServiceRequest,
  listStudentRequestsForStudent,
  normalizeRequestKind,
  summarizeRequestCounts,
} from "@/lib/student-requests";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

/** GET /api/student-portal/requests — list the logged-in student's submitted marksheet & office requests */
export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireStudentAuth();
    const [requests, school] = await Promise.all([
      listStudentRequestsForStudent(session.schoolId, session.userId),
      prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { name: true, phone: true, email: true },
      }),
    ]);

    return mobileJson(
      {
        requests,
        counts: summarizeRequestCounts(requests),
        school: school || { name: session.schoolName || "School", phone: null, email: null },
      },
      undefined,
      origin,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("student-portal requests GET:", error);
    return mobileJson({ error: "Failed to load requests" }, { status: 500 }, origin);
  }
}

/** POST /api/student-portal/requests — submit marksheet print, bonafide, LC, or correction request to Admin */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireStudentAuth();
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    const kind = normalizeRequestKind(body.kind || body.type);
    const examId = typeof body.examId === "string" ? body.examId.trim() : null;
    const examName = typeof body.examName === "string" ? body.examName.trim() : null;
    const academicYear = typeof body.academicYear === "string" ? body.academicYear.trim() : null;
    const termKey = typeof body.termKey === "string" ? body.termKey.trim() : null;
    const reason = typeof body.reason === "string" ? body.reason.trim() : null;

    const { item, alreadyExists } = await createStudentServiceRequest({
      schoolId: session.schoolId,
      userId: session.userId,
      studentId: session.studentId,
      kind,
      examId,
      examName,
      academicYear,
      termKey,
      reason,
    });

    return mobileJson(
      {
        ok: true,
        alreadyExists,
        request: item,
        message: alreadyExists
          ? "આ વિનંતી પહેલેથી જ શાળા એડમિન પાસે મોકલાઈ છે."
          : "તમારી વિનંતી શાળા એડમિન / ઓફિસને મોકલી દેવામાં આવી છે.",
      },
      { status: alreadyExists ? 200 : 201 },
      origin,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("student-portal requests POST:", error);
    return mobileJson({ error: "Failed to submit request" }, { status: 500 }, origin);
  }
}
