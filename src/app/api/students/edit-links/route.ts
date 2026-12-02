import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { enrolledStudentStatusFilter } from "@/lib/student-list-filters";
import { sortStudentsBySavedRoll } from "@/lib/roll-order";
import {
  cleanEditLinkFields,
  formatStoredEditLink,
  generateEditLinkCode,
  generateEditLinkPassword,
  sealEditLinkPassword,
  type EditLinkField,
} from "@/lib/student-edit-link";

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

export async function GET() {
  try {
    const session = await requireSchoolAuth(["school_admin"]);
    const links = await prisma.studentEditLink.findMany({
      where: { schoolId: session.schoolId },
      include: linkInclude,
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return NextResponse.json({ links: links.map(formatStoredEditLink) });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[edit-links GET]", error);
    return NextResponse.json({ error: "Failed to load links" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSchoolAuth(["school_admin"]);
    const body = await request.json();
    const rawIds: string[] = Array.isArray(body.classIds)
      ? body.classIds.map((v: unknown) => String(v || "").trim()).filter(Boolean)
      : [];
    const singleId = String(body.classId || "").trim();
    const classIds = Array.from(new Set(rawIds.length ? rawIds : singleId ? [singleId] : []));

    const fields = cleanEditLinkFields(body.fields);
    if (!classIds.length) {
      return NextResponse.json({ error: "Select a class" }, { status: 400 });
    }
    if (!fields.length) {
      return NextResponse.json({ error: "Select at least one field" }, { status: 400 });
    }

    const schoolClasses = await prisma.schoolClass.findMany({
      where: { id: { in: classIds }, schoolId: session.schoolId },
    });
    if (!schoolClasses.length) {
      return NextResponse.json({ error: "Class not found" }, { status: 404 });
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
      return NextResponse.json(
        { error: "Selected classes have no active students" },
        { status: 400 },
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

    return NextResponse.json({
      link: formatted[0],
      links: formatted,
      createdCount: formatted.length,
      students,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[edit-links POST]", error);
    return NextResponse.json({ error: "Failed to create edit link" }, { status: 500 });
  }
}
