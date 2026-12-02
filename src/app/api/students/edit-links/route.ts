import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { enrolledStudentStatusFilter } from "@/lib/student-list-filters";
import { sortStudentsBySavedRoll } from "@/lib/roll-order";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { getTeacherScope } from "@/lib/teacher-scope";
import {
  cleanEditLinkFields,
  formatStoredEditLink,
  generateEditLinkCode,
  generateEditLinkPassword,
  sealEditLinkPassword,
  type EditLinkField,
} from "@/lib/student-edit-link";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

async function teacherAllowedClassIds(session: Awaited<ReturnType<typeof requireSchoolAuth>>) {
  if (session.role !== "teacher") return null;
  const scope = await getTeacherScope(session);
  return Array.from(
    new Set([
      ...scope.homeroomClassIds,
      ...scope.attendanceClassIds,
      ...scope.marksClassIds,
    ]),
  );
}

const linkInclude = {
  schoolClass: {
    select: { id: true, name: true, standard: true, section: true, academicYear: true },
  },
} as const;

async function createUniqueLinkForClass(params: {
  schoolId: string;
  classId: string;
  fields: EditLinkField[];
  userId: string;
}) {
  const password = generateEditLinkPassword();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateEditLinkCode();
    try {
      return await prisma.studentEditLink.create({
        data: {
          schoolId: params.schoolId,
          classId: params.classId,
          code,
          passwordEnc: sealEditLinkPassword(password),
          fieldsJson: params.fields,
          createdById: params.userId,
        },
        include: linkInclude,
      });
    } catch (error) {
      const codeTaken =
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: string }).code === "P2002";
      if (!codeTaken || attempt === 4) throw error;
    }
  }
  return null;
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["school_admin", "supervisor", "clerk", "teacher"]);
    const scopedClassIds = await teacherAllowedClassIds(session);
    const links = await prisma.studentEditLink.findMany({
      where: {
        schoolId: session.schoolId,
        ...(scopedClassIds ? { classId: { in: scopedClassIds.length ? scopedClassIds : ["__none__"] } } : {}),
      },
      include: linkInclude,
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return mobileJson({ links: links.map(formatStoredEditLink) }, undefined, origin);
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("[edit-links GET]", error);
    return mobileJson({ error: "Failed to load links" }, { status: 500 }, origin);
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["school_admin", "supervisor", "clerk", "teacher"]);
    const scopedClassIds = await teacherAllowedClassIds(session);
    const body = await request.json();
    const rawIds: string[] = Array.isArray(body.classIds)
      ? body.classIds.map((v: unknown) => String(v || "").trim()).filter(Boolean)
      : [];
    const singleId = String(body.classId || "").trim();
    const classIds = Array.from(new Set(rawIds.length ? rawIds : singleId ? [singleId] : []));

    const fields = cleanEditLinkFields(body.fields);
    if (!classIds.length) {
      return mobileJson({ error: "Select a class" }, { status: 400 }, origin);
    }
    if (!fields.length) {
      return mobileJson({ error: "Select at least one field" }, { status: 400 }, origin);
    }
    if (scopedClassIds) {
      const allowedSet = new Set(scopedClassIds);
      const unauthorized = classIds.some((id) => !allowedSet.has(id));
      if (unauthorized) {
        return mobileJson(
          { error: "Teachers can only create edit links for their own assigned classes" },
          { status: 403 },
          origin,
        );
      }
    }

    const schoolClasses = await prisma.schoolClass.findMany({
      where: { id: { in: classIds }, schoolId: session.schoolId },
    });
    if (!schoolClasses.length) {
      return mobileJson({ error: "Class not found" }, { status: 404 }, origin);
    }

    const createdLinks = [];
    for (const schoolClass of schoolClasses) {
      const studentCount = await prisma.student.count({
        where: {
          schoolId: session.schoolId,
          classId: schoolClass.id,
          status: enrolledStudentStatusFilter(),
        },
      });
      if (!studentCount) continue;
      const created = await createUniqueLinkForClass({
        schoolId: session.schoolId,
        classId: schoolClass.id,
        fields,
        userId: session.userId,
      });
      if (created) createdLinks.push(created);
    }

    if (!createdLinks.length) {
      return mobileJson(
        { error: "Selected classes have no active students" },
        { status: 400 },
        origin,
      );
    }

    const formatted = createdLinks.map(formatStoredEditLink);
    const firstClassId = createdLinks[0]!.classId;
    const students =
      createdLinks.length === 1
        ? sortStudentsBySavedRoll(
            await prisma.student.findMany({
              where: {
                schoolId: session.schoolId,
                classId: firstClassId,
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
                fatherName: true,
                fatherNameGu: true,
                gender: true,
                grNumber: true,
                rollNumber: true,
              },
            }),
          )
        : [];

    return mobileJson(
      {
        link: formatted[0],
        links: formatted,
        createdCount: formatted.length,
        students,
      },
      undefined,
      origin,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("[edit-links POST]", error);
    return mobileJson({ error: "Failed to create edit link" }, { status: 500 }, origin);
  }
}
