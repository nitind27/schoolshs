import { NextRequest } from "next/server";
import { AuthError, requireStudentAuth } from "@/lib/auth";
import { loadSchoolHolidays } from "@/lib/holidays/load-school-holidays";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

/** GET /api/student-portal/holidays — read-only school holiday calendar for students */
export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireStudentAuth();
    const { searchParams } = new URL(request.url);
    const year = searchParams.get("year") || String(new Date().getFullYear());
    const month = searchParams.get("month") || "";
    const type = searchParams.get("type") || "";

    const data = await loadSchoolHolidays({
      schoolId: session.schoolId,
      year,
      month,
      type,
    });

    const todayIso = new Date().toISOString().slice(0, 10);
    const upcoming = data.holidays.filter((h) => h.date >= todayIso).slice(0, 5);

    return mobileJson({ ...data, upcoming }, undefined, origin);
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("student-portal holidays GET:", error);
    return mobileJson({ error: "Failed to load holidays" }, { status: 500 }, origin);
  }
}
