import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { getTeacherScope } from "@/lib/teacher-scope";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

/** Logged-in teacher's own staff profile, monthly attendance & payroll history */
export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["teacher", "school_admin"]);
    if (!session.staffId) {
      return mobileJson(
        { linked: false, staff: null, attendance: [], payroll: [], classes: [] },
        undefined,
        origin,
      );
    }

    const now = new Date();
    const yearParam = parseInt(
      request.nextUrl.searchParams.get("year") || String(now.getFullYear()),
      10,
    );
    const year = Number.isFinite(yearParam) ? yearParam : now.getFullYear();

    const [staff, attendance, payroll, scope] = await Promise.all([
      prisma.staff.findFirst({
        where: { id: session.staffId, schoolId: session.schoolId },
        select: {
          id: true,
          employeeId: true,
          firstName: true,
          lastName: true,
          firstNameGu: true,
          lastNameGu: true,
          designation: true,
          department: true,
          mobileNumber: true,
          email: true,
          gender: true,
          qualification: true,
          payLevel: true,
          dateOfJoining: true,
          dateOfBirth: true,
          photoPath: true,
          isActive: true,
        },
      }),
      prisma.staffAttendanceMonth.findMany({
        where: { schoolId: session.schoolId, staffId: session.staffId, year },
        orderBy: [{ year: "desc" }, { month: "desc" }],
        select: {
          id: true,
          month: true,
          year: true,
          presentDays: true,
          absentDays: true,
          leaveDays: true,
          halfDays: true,
          daysJson: true,
          note: true,
          updatedAt: true,
        },
      }),
      prisma.staffPayroll.findMany({
        where: { schoolId: session.schoolId, staffId: session.staffId },
        orderBy: [{ year: "desc" }, { month: "desc" }],
        take: 12,
        select: {
          id: true,
          month: true,
          year: true,
          workingDays: true,
          presentDays: true,
          absentDays: true,
          grossSalary: true,
          deductions: true,
          netSalary: true,
          paymentStatus: true,
          paidAt: true,
          note: true,
        },
      }),
      getTeacherScope(session),
    ]);

    return mobileJson(
      {
        linked: Boolean(staff),
        staff,
        year,
        attendance,
        payroll,
        classes: scope.classes,
      },
      undefined,
      origin,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("GET /api/teacher/my-profile:", error);
    return mobileJson({ error: "Failed to load teacher profile" }, { status: 500 }, origin);
  }
}
