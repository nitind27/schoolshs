import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { compareRollNumbers } from "@/lib/attendance";
import { enrolledStudentStatusFilter } from "@/lib/student-list-filters";
import { findTeacherEditLinkClassIds } from "@/lib/edit-link-notifications";
import {
  issueStudentLoginPin,
  readStudentPinState,
  readStudentSelfPassword,
} from "@/lib/student-account";
import { studentListName } from "@/lib/student-names";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

async function loadClassSlipPayload(
  schoolId: string,
  classId: string,
  { canViewStudentPassword = false }: { canViewStudentPassword?: boolean } = {},
) {
  const [schoolClass, school, settings] = await Promise.all([
    prisma.schoolClass.findFirst({
      where: { id: classId, schoolId },
      select: {
        id: true,
        name: true,
        standard: true,
        section: true,
        academicYear: true,
      },
    }),
    prisma.school.findUnique({
      where: { id: schoolId },
      select: { name: true, code: true },
    }),
    prisma.schoolSettings.findUnique({
      where: { schoolId },
      select: { schoolName: true },
    }),
  ]);

  if (!schoolClass) {
    throw new AuthError("Class not found", 404);
  }

  const students = await prisma.student.findMany({
    where: {
      schoolId,
      classId,
      status: enrolledStudentStatusFilter(),
    },
    select: {
      id: true,
      firstName: true,
      middleName: true,
      surname: true,
      firstNameGu: true,
      middleNameGu: true,
      surnameGu: true,
      grNumber: true,
      rollNumber: true,
      dateOfBirth: true,
      user: {
        select: {
          id: true,
          email: true,
          passwordEnc: true,
          passwordChangedAt: true,
          mustChangePassword: true,
          emailVerified: true,
          lastLoginAt: true,
        },
      },
    },
  });

  students.sort(
    (a, b) =>
      compareRollNumbers(a.rollNumber, b.rollNumber) ||
      a.surname.localeCompare(b.surname) ||
      a.firstName.localeCompare(b.firstName),
  );

  const items = students.map((st) => {
    const state = readStudentPinState(st.user);
    const studentPassword = canViewStudentPassword
      ? readStudentSelfPassword(st.user)
      : null;
    return {
      studentId: st.id,
      name: studentListName(st),
      rollNumber: st.rollNumber || "",
      grNumber: st.grNumber || "",
      dateOfBirth: st.dateOfBirth || "",
      hasGrNumber: Boolean(st.grNumber?.trim()),
      hasAccount: state.hasAccount,
      isActivated: state.isActivated,
      mustChangePassword: state.mustChangePassword,
      isLegacyTemp: state.isLegacyTemp,
      pin: state.pendingPin,
      studentPassword,
      passwordChangedAt:
        canViewStudentPassword && state.isActivated
          ? (st.user?.passwordChangedAt?.toISOString() ?? null)
          : null,
      lastLoginAt: st.user?.lastLoginAt?.toISOString() ?? null,
    };
  });

  return {
    school: {
      name: settings?.schoolName || school?.name || "School",
      code: school?.code || "",
    },
    schoolClass,
    canViewStudentPassword,
    students: items,
    summary: {
      total: items.length,
      activated: items.filter((i) => i.isActivated).length,
      pinReady: items.filter((i) => !i.isActivated && Boolean(i.pin)).length,
      needsPin: items.filter((i) => !i.isActivated && !i.pin).length,
    },
  };
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["school_admin", "supervisor", "clerk", "teacher"]);
    const scopedClassIds = await findTeacherEditLinkClassIds(session);
    const classId = request.nextUrl.searchParams.get("classId")?.trim() || "";

    const classes = await prisma.schoolClass.findMany({
      where: {
        schoolId: session.schoolId,
        ...(scopedClassIds
          ? { id: { in: scopedClassIds.length ? scopedClassIds : ["__none__"] } }
          : {}),
      },
      orderBy: [{ standard: "asc" }, { section: "asc" }],
      select: {
        id: true,
        name: true,
        standard: true,
        section: true,
        academicYear: true,
        _count: {
          select: {
            students: { where: { status: enrolledStudentStatusFilter() } },
          },
        },
      },
    });

    if (!classId) {
      return mobileJson({ classes }, undefined, origin);
    }

    if (scopedClassIds && !scopedClassIds.includes(classId)) {
      return mobileJson(
        { error: "Teachers can only view login slips for their own classes" },
        { status: 403 },
        origin,
      );
    }

    const canViewStudentPassword = session.role === "school_admin";
    const payload = await loadClassSlipPayload(session.schoolId, classId, {
      canViewStudentPassword,
    });
    return mobileJson({ classes, ...payload }, undefined, origin);
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("[login-slips GET]", e);
    return mobileJson({ error: "Failed to load student login slips" }, { status: 500 }, origin);
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["school_admin", "supervisor", "clerk", "teacher"]);
    const scopedClassIds = await findTeacherEditLinkClassIds(session);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "generate_missing").trim();

    if (action === "reset_student") {
      const studentId = String(body.studentId || "").trim();
      if (!studentId) {
        return mobileJson({ error: "studentId is required" }, { status: 400 }, origin);
      }
      const student = await prisma.student.findFirst({
        where: {
          id: studentId,
          schoolId: session.schoolId,
          status: enrolledStudentStatusFilter(),
        },
        select: {
          id: true,
          schoolId: true,
          classId: true,
          email: true,
          grNumber: true,
          firstName: true,
          middleName: true,
          surname: true,
          status: true,
        },
      });
      if (!student) {
        return mobileJson({ error: "Student not found" }, { status: 404 }, origin);
      }
      if (
        scopedClassIds &&
        (!student.classId || !scopedClassIds.includes(student.classId))
      ) {
        return mobileJson(
          { error: "Teachers can only reset login PINs for their own class students" },
          { status: 403 },
          origin,
        );
      }
      const res = await issueStudentLoginPin(student);
      const canViewStudentPassword = session.role === "school_admin";
      const classPayload = student.classId
        ? await loadClassSlipPayload(session.schoolId, student.classId, {
            canViewStudentPassword,
          })
        : null;
      return mobileJson(
        {
          success: true,
          studentId: student.id,
          pin: res.pin,
          ...(classPayload || {}),
        },
        undefined,
        origin,
      );
    }

    const classId = String(body.classId || "").trim();
    if (!classId) {
      return mobileJson({ error: "classId is required" }, { status: 400 }, origin);
    }
    if (scopedClassIds && !scopedClassIds.includes(classId)) {
      return mobileJson(
        { error: "Teachers can only manage login slips for their own classes" },
        { status: 403 },
        origin,
      );
    }

    const students = await prisma.student.findMany({
      where: {
        schoolId: session.schoolId,
        classId,
        status: enrolledStudentStatusFilter(),
      },
      select: {
        id: true,
        schoolId: true,
        email: true,
        grNumber: true,
        firstName: true,
        middleName: true,
        surname: true,
        status: true,
      },
    });

    const onlyPending = action !== "reset_class_all";
    let issuedCount = 0;
    for (const student of students) {
      const issued = await issueStudentLoginPin(student, {
        onlyIfMissingOrLegacy: onlyPending,
      });
      if (issued.pin) issuedCount += 1;
    }

    const payload = await loadClassSlipPayload(session.schoolId, classId, {
      canViewStudentPassword: session.role === "school_admin",
    });
    return mobileJson(
      {
        success: true,
        issuedCount,
        ...payload,
      },
      undefined,
      origin,
    );
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("[login-slips POST]", e);
    return mobileJson({ error: "Failed to generate student PINs" }, { status: 500 }, origin);
  }
}
