import { NextRequest, NextResponse } from "next/server";
import { requireSchoolAuth, requireStudentAuth, AuthError } from "@/lib/auth";
import { buildExamPrintPayload } from "@/lib/results/print-builder";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const examId = searchParams.get("examId");
    const studentId = searchParams.get("studentId");
    const classId = searchParams.get("classId");
    const termKeyParam = searchParams.get("term") || "";
    const semParam = searchParams.get("sem") || "";

    if (!examId) {
      return NextResponse.json({ error: "examId required" }, { status: 400 });
    }

    let schoolId: string;
    let filterStudentId = studentId;

    try {
      const session = await requireSchoolAuth(["school_admin", "teacher", "clerk"]);
      schoolId = session.schoolId;
    } catch {
      const session = await requireStudentAuth();
      schoolId = session.schoolId!;
      filterStudentId = session.studentId;
    }

    const payload = await buildExamPrintPayload({
      schoolId,
      examId,
      filterStudentId,
      classId,
      termKeyParam,
      semParam,
    });

    if (!payload) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return NextResponse.json(payload);
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error(e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
