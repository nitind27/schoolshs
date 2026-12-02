import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { getTeacherScope } from "@/lib/teacher-scope";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { normalizeStudentRow, validateStudent } from "@/lib/validation";
import { fillStudentGuNames } from "@/lib/gujarati/transliterate-server";
import { findStudentsByGrNumber, syncGrEntryForStudent } from "@/lib/gr-student-sync";
import { toStudentUncheckedUpdate } from "@/lib/student-write";
import { applyStudentPlacement } from "@/lib/student-placement";
import {
  assertStudentAccountEmailAvailable,
  syncStudentPortalAccount,
} from "@/lib/student-account";
import { logStudentEdits, studentAuditLabel } from "@/lib/change-log";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

async function resolveTeacherOwnedStudent(
  session: Awaited<ReturnType<typeof requireSchoolAuth>>,
  studentId: string,
) {
  const student = await prisma.student.findFirst({
    where: { id: studentId, schoolId: session.schoolId },
    include: {
      schoolClass: {
        select: { id: true, name: true, standard: true, section: true, stream: true, academicYear: true },
      },
    },
  });
  if (!student) {
    throw new AuthError("Student not found", 404);
  }
  if (session.role === "school_admin") {
    return { student, allowedClassIds: null as Set<string> | null };
  }
  const scope = await getTeacherScope(session);
  const allowedClassIds = new Set([
    ...scope.homeroomClassIds,
    ...scope.attendanceClassIds,
    ...scope.marksClassIds,
  ]);
  if (!student.classId || !allowedClassIds.has(student.classId)) {
    throw new AuthError("You can only view or edit students in your own assigned classes", 403);
  }
  return { student, allowedClassIds };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["teacher", "school_admin"]);
    const { id } = await params;
    const { student } = await resolveTeacherOwnedStudent(session, id);
    return mobileJson({ student }, undefined, origin);
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("GET /api/teacher/students/[id]:", error);
    return mobileJson({ error: "Failed to load student" }, { status: 500 }, origin);
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["teacher", "school_admin"]);
    const { id } = await params;
    const { student: existing, allowedClassIds } = await resolveTeacherOwnedStudent(session, id);

    const body = (await request.json()) as Record<string, unknown>;
    const isDraft = body.draft === true;

    // Preserve immutable ownership / existing values when editing partial form payloads
    const mergedInput: Record<string, unknown> = {
      ...existing,
      ...body,
      id: existing.id,
      schoolId: existing.schoolId,
    };

    const targetClassId =
      typeof mergedInput.classId === "string" ? mergedInput.classId.trim() : existing.classId;
    if (
      allowedClassIds &&
      targetClassId &&
      targetClassId !== existing.classId &&
      !allowedClassIds.has(targetClassId)
    ) {
      return mobileJson(
        { error: "Cannot move student outside your assigned classes" },
        { status: 403 },
        origin,
      );
    }

    const data = await fillStudentGuNames(normalizeStudentRow(mergedInput));

    if (data.classId) {
      const assignedClass = await prisma.schoolClass.findFirst({
        where: { id: data.classId, schoolId: session.schoolId },
      });
      if (!assignedClass) {
        return mobileJson(
          { error: "Selected class not found for this school" },
          { status: 400 },
          origin,
        );
      }
      if (!isDraft) {
        const placed = applyStudentPlacement(data as Record<string, unknown>, assignedClass);
        if (placed.error) {
          return mobileJson({ error: placed.error }, { status: 400 }, origin);
        }
      } else {
        data.standard = assignedClass.standard;
        data.section = assignedClass.section;
        data.institutionName = assignedClass.institutionName || data.institutionName;
        data.institutionDistrict = assignedClass.institutionDistrict || data.institutionDistrict;
        data.financialYear = assignedClass.academicYear || data.financialYear;
        data.courseName = data.courseName || `Class ${assignedClass.standard}`;
      }
    }

    const errors = validateStudent(data);

    const nextGr = String(data.grNumber || "").trim();
    const prevGr = String(existing.grNumber || "").trim();
    if (nextGr && nextGr !== prevGr) {
      const others = await findStudentsByGrNumber(session.schoolId, nextGr, id);
      if (others.length) {
        return mobileJson(
          {
            error: `GR ${nextGr} is already used by another student`,
            code: "DUPLICATE_GR",
            students: others.map((row) => ({
              id: row.id,
              grNumber: row.grNumber,
              firstName: row.firstName,
              surname: row.surname,
              standard: row.standard,
              section: row.section,
              status: row.status,
            })),
          },
          { status: 409 },
          origin,
        );
      }
    }

    await assertStudentAccountEmailAvailable(data.email, id);

    const nextStatus = isDraft
      ? "draft"
      : existing.status === "submitted" || existing.status === "approved"
        ? existing.status
        : errors.length === 0
          ? "ready"
          : "draft";

    const updated = await prisma.student.update({
      where: { id },
      data: toStudentUncheckedUpdate(data as Record<string, unknown>, {
        schoolId: session.schoolId,
        status: nextStatus,
        validationErrors: errors.length > 0 ? JSON.stringify(errors) : null,
      }),
      include: {
        schoolClass: {
          select: { id: true, name: true, standard: true, section: true, stream: true, academicYear: true },
        },
      },
    });

    await syncStudentPortalAccount(updated);
    if (updated.grNumber?.trim() && updated.status !== "draft") {
      await syncGrEntryForStudent(session.schoolId, updated);
    }

    await logStudentEdits(
      session,
      updated.id,
      studentAuditLabel(updated),
      existing,
      updated,
    );

    return mobileJson({ success: true, student: updated, errors }, undefined, origin);
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("PUT /api/teacher/students/[id]:", error);
    return mobileJson({ error: "Failed to update student details" }, { status: 500 }, origin);
  }
}
