import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireStudentAuth } from "@/lib/auth";
import { DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

/** GET /api/student-portal/school — class subjects, assigned teachers, and school details */
export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireStudentAuth();

    const [student, school, settings] = await Promise.all([
      prisma.student.findFirst({
        where: { id: session.studentId, schoolId: session.schoolId },
        select: {
          id: true,
          standard: true,
          section: true,
          rollNumber: true,
          grNumber: true,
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
                  mobileNumber: true,
                },
              },
            },
          },
        },
      }),
      prisma.school.findUnique({
        where: { id: session.schoolId },
        select: {
          id: true,
          name: true,
          code: true,
          district: true,
          taluka: true,
          city: true,
          pincode: true,
          address: true,
          phone: true,
          alternatePhone: true,
          email: true,
          website: true,
          principalName: true,
          schoolType: true,
          boardAffiliation: true,
          udiseCode: true,
        },
      }),
      prisma.schoolSettings.findFirst({
        where: { schoolId: session.schoolId },
        select: { academicYear: true, schoolName: true },
      }),
    ]);

    if (!student || !school) {
      return mobileJson({ error: "Student or school not found" }, { status: 404 }, origin);
    }

    const academicYear =
      student.schoolClass?.academicYear || settings?.academicYear || DEFAULT_ACADEMIC_YEAR;

    let subjects: {
      id: string;
      name: string;
      code: string;
      shortName: string;
      type: string;
      maxMarks: number;
      teacherName: string | null;
    }[] = [];

    if (student.classId) {
      const [classSubjects, timetableRows] = await Promise.all([
        prisma.classSubject.findMany({
          where: { classId: student.classId, isActive: true },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        }),
        prisma.timetableEntry.findMany({
          where: {
            schoolId: session.schoolId,
            classId: student.classId,
            academicYear,
          },
          select: {
            subject: true,
            teacher: { select: { firstName: true, lastName: true } },
          },
        }),
      ]);

      const subjectTeacherMap = new Map<string, string>();
      for (const row of timetableRows) {
        if (row.subject && row.teacher) {
          const tName = `${row.teacher.firstName} ${row.teacher.lastName}`.trim();
          if (tName) subjectTeacherMap.set(row.subject.trim().toLowerCase(), tName);
        }
      }

      subjects = classSubjects.map((cs) => {
        const matchedTeacher =
          subjectTeacherMap.get(cs.name.trim().toLowerCase()) ||
          (cs.shortName ? subjectTeacherMap.get(cs.shortName.trim().toLowerCase()) : undefined) ||
          null;
        return {
          id: cs.id,
          name: cs.name,
          code: cs.code,
          shortName: cs.shortName,
          type: cs.type,
          maxMarks: cs.maxMarks,
          teacherName: matchedTeacher,
        };
      });
    }

    const ct = student.schoolClass?.classTeacher;

    return mobileJson(
      {
        academicYear,
        school: {
          ...school,
          nameGu:
            settings?.schoolName && settings.schoolName !== school.name
              ? settings.schoolName
              : null,
        },
        classInfo: student.schoolClass
          ? {
              id: student.schoolClass.id,
              name: student.schoolClass.name,
              standard: student.schoolClass.standard,
              section: student.schoolClass.section,
              stream: student.schoolClass.stream,
            }
          : {
              id: null,
              name: `Std ${student.standard}${student.section ? `-${student.section}` : ""}`,
              standard: student.standard,
              section: student.section || "",
              stream: "",
            },
        classTeacher: ct
          ? {
              id: ct.id,
              name: `${ct.firstName} ${ct.lastName}`.trim(),
              designation: ct.designation,
              subject: null,
              phone: ct.mobileNumber,
            }
          : null,
        subjects,
      },
      undefined,
      origin,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("student-portal school GET:", error);
    return mobileJson({ error: "Failed to load school info" }, { status: 500 }, origin);
  }
}
