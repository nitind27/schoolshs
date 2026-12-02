import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requireStudentAuth, AuthError } from "@/lib/auth";
import {
  attendancePercent,
  countMarkedDays,
  countMonthAbsent,
  countMonthHalf,
  countMonthPresent,
  emptyDays,
  parseDaysJson,
} from "@/lib/attendance";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { parseExamTermMeta, resolveTermAttendanceForStudent } from "@/lib/results/exam-terms";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");

  try {
    const session = await requireStudentAuth();
    const { searchParams } = new URL(request.url);
    const month = parseInt(searchParams.get("month") || String(new Date().getMonth() + 1), 10);
    const year = parseInt(searchParams.get("year") || String(new Date().getFullYear()), 10);

    const student = await prisma.student.findFirst({
      where: { id: session.studentId, schoolId: session.schoolId },
      select: {
        id: true,
        firstName: true,
        surname: true,
        rollNumber: true,
        grNumber: true,
        standard: true,
        section: true,
        classId: true,
      },
    });

    if (!student) {
      return mobileJson({ error: "Student not found" }, { status: 404 }, origin);
    }

    const [yearRecords, classExams] = await Promise.all([
      prisma.studentAttendanceMonth.findMany({
        where: {
          schoolId: session.schoolId,
          studentId: session.studentId,
          year,
        },
        orderBy: { month: "asc" },
      }),
      prisma.exam.findMany({
        where: {
          schoolId: session.schoolId,
          standard: student.standard,
        },
        select: {
          id: true,
          name: true,
          academicYear: true,
          section: true,
          termMeta: true,
        },
        orderBy: [{ academicYear: "desc" }, { updatedAt: "desc" }],
        take: 10,
      }),
    ]);

    const record = yearRecords.find((r) => r.month === month) ?? null;
    const days = record ? parseDaysJson(record.daysJson) : emptyDays();
    const present = countMonthPresent(days);
    const absent = countMonthAbsent(days);
    const half = countMonthHalf(days);
    const markedDays = countMarkedDays(days);

    let yrPresent = 0;
    let yrAbsent = 0;
    let yrHalf = 0;
    let yrMarked = 0;

    const yearMonths = yearRecords.map((r) => {
      const d = parseDaysJson(r.daysJson);
      const p = countMonthPresent(d);
      const a = countMonthAbsent(d);
      const h = countMonthHalf(d);
      const m = countMarkedDays(d);
      yrPresent += p;
      yrAbsent += a;
      yrHalf += h;
      yrMarked += m;
      return {
        month: r.month,
        present: p,
        absent: a,
        half: h,
        markedDays: m,
        percent: attendancePercent(p, m),
        cumulative: r.cumulative,
      };
    });

    const examAttendance = classExams
      .filter((ex) => !ex.section || !student.section || ex.section === student.section)
      .map((ex) => {
        const meta = parseExamTermMeta(ex.termMeta);
        const resolved = resolveTermAttendanceForStudent(meta, student.id);
        return {
          examId: ex.id,
          examName: ex.name,
          academicYear: ex.academicYear,
          sem1: resolved.sem1,
          sem2: resolved.sem2,
          annual: resolved.annual,
        };
      })
      .filter(
        (ex) =>
          ex.sem1.total != null ||
          ex.sem1.present != null ||
          ex.sem2.total != null ||
          ex.sem2.present != null ||
          ex.annual.total != null ||
          ex.annual.present != null,
      );

    return mobileJson(
      {
        student: {
          id: student.id,
          firstName: student.firstName,
          surname: student.surname,
          rollNumber: student.rollNumber,
          grNumber: student.grNumber,
          standard: student.standard,
          section: student.section,
        },
        month,
        year,
        present,
        absent,
        half,
        markedDays,
        notMarked: 31 - markedDays,
        percent: attendancePercent(present, markedDays),
        monthTotal: record?.monthTotal ?? present,
        prevTotal: record?.prevTotal ?? 0,
        cumulative: record?.cumulative ?? present,
        days,
        yearMonths,
        yearlyTotals: {
          present: yrPresent,
          absent: yrAbsent,
          half: yrHalf,
          markedDays: yrMarked,
          percent: attendancePercent(yrPresent, yrMarked),
        },
        examAttendance,
      },
      undefined,
      origin,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("GET student-portal/attendance:", error);
    return mobileJson({ error: "Failed to load attendance" }, { status: 500 }, origin);
  }
}
