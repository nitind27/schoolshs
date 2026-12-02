import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireStudentAuth } from "@/lib/auth";
import { DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { enabledDays, SCHOOL_SUBJECTS, type TimetableCell } from "@/lib/timetable";
import { getOrCreateTimetableConfig, getReleasedClassIds } from "@/lib/timetable-server";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

/** GET /api/student-portal/timetable — weekly schedule for the logged-in student's class */
export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireStudentAuth();
    const { searchParams } = new URL(request.url);

    const [student, settings] = await Promise.all([
      prisma.student.findFirst({
        where: { id: session.studentId, schoolId: session.schoolId },
        select: {
          id: true,
          standard: true,
          section: true,
          classId: true,
          schoolClass: {
            select: {
              id: true,
              name: true,
              standard: true,
              section: true,
              stream: true,
              academicYear: true,
              classTeacher: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  designation: true,
                },
              },
            },
          },
        },
      }),
      prisma.schoolSettings.findFirst({
        where: { schoolId: session.schoolId },
        select: { academicYear: true, schoolName: true },
      }),
    ]);

    if (!student) {
      return mobileJson({ error: "Student not found" }, { status: 404 }, origin);
    }

    const academicYear =
      searchParams.get("academicYear") ||
      student.schoolClass?.academicYear ||
      settings?.academicYear ||
      DEFAULT_ACADEMIC_YEAR;

    const [daysConfig, releasedClassIds] = await Promise.all([
      getOrCreateTimetableConfig(session.schoolId, academicYear),
      getReleasedClassIds(session.schoolId, academicYear),
    ]);

    const days = enabledDays(daysConfig);
    const classTeacher = student.schoolClass?.classTeacher;
    const classInfo = student.schoolClass
      ? {
          id: student.schoolClass.id,
          name: student.schoolClass.name,
          standard: student.schoolClass.standard,
          section: student.schoolClass.section,
          stream: student.schoolClass.stream,
          classTeacherName: classTeacher
            ? `${classTeacher.firstName} ${classTeacher.lastName}`.trim()
            : null,
          classTeacherDesignation: classTeacher?.designation || null,
        }
      : {
          id: null,
          name: `Std ${student.standard}${student.section ? `-${student.section}` : ""}`,
          standard: student.standard,
          section: student.section || "",
          stream: "",
          classTeacherName: null,
          classTeacherDesignation: null,
        };

    const released = Boolean(student.classId && releasedClassIds.has(student.classId));
    if (!student.classId || !released) {
      return mobileJson(
        {
          schoolName: settings?.schoolName || session.schoolName,
          academicYear,
          released: false,
          classInfo,
          days,
          entries: [] as TimetableCell[],
          subjects: SCHOOL_SUBJECTS,
          message: student.classId ? "not_released" : "no_class",
        },
        undefined,
        origin,
      );
    }

    const entries = await prisma.timetableEntry.findMany({
      where: {
        schoolId: session.schoolId,
        academicYear,
        classId: student.classId,
      },
      include: {
        teacher: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: [{ dayOfWeek: "asc" }, { periodIndex: "asc" }],
    });

    const mapped: TimetableCell[] = entries.map((e) => ({
      dayOfWeek: e.dayOfWeek,
      periodIndex: e.periodIndex,
      subject: e.subject,
      teacherId: e.teacherId,
      teacherName: e.teacher
        ? `${e.teacher.firstName} ${e.teacher.lastName}`.trim()
        : null,
      room: e.room,
      classId: e.classId,
      className: classInfo.name,
    }));

    return mobileJson(
      {
        schoolName: settings?.schoolName || session.schoolName,
        academicYear,
        released: true,
        classInfo,
        days,
        entries: mapped,
        subjects: SCHOOL_SUBJECTS,
      },
      undefined,
      origin,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("student-portal timetable GET:", error);
    return mobileJson({ error: "Failed to load timetable" }, { status: 500 }, origin);
  }
}
