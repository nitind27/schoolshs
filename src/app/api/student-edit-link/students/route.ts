import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { enrolledStudentStatusFilter } from "@/lib/student-list-filters";
import { sortStudentsBySavedRoll } from "@/lib/roll-order";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import {
  EDIT_LINK_FIELDS,
  editLinkPrismaSelect,
  readEditLinkToken,
  readStoredFields,
  type EditLinkField,
} from "@/lib/student-edit-link";
import { mergeReligionNames } from "@/lib/school-religions";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

function resolveParsedLinkToken(request: NextRequest) {
  const customHeader = request.headers.get("x-edit-link-token")?.trim() || "";
  const queryToken = request.nextUrl.searchParams.get("token")?.trim() || "";
  const authHeader = request.headers.get("authorization") || "";
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const bearerToken = bearerMatch?.[1]?.trim() || "";
  for (const candidate of [customHeader, queryToken, bearerToken]) {
    if (!candidate) continue;
    const parsed = readEditLinkToken(candidate);
    if (parsed) return parsed;
  }
  return null;
}

async function openLink(request: NextRequest) {
  const parsed = resolveParsedLinkToken(request);
  if (!parsed) return null;
  const link = await prisma.studentEditLink.findFirst({
    where: { id: parsed.linkId, isActive: true },
    include: {
      schoolClass: { select: { id: true, name: true, standard: true, section: true } },
    },
  });
  return link;
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const link = await openLink(request);
    if (!link) return mobileJson({ error: "Open the link again" }, { status: 401 }, origin);

    const fields = readStoredFields(link.fieldsJson);
    const students = sortStudentsBySavedRoll(
      (await prisma.student.findMany({
        where: {
          schoolId: link.schoolId,
          classId: link.classId,
          status: enrolledStudentStatusFilter(),
        },
        select: editLinkPrismaSelect(),
      })) as Array<{
        id: string;
        firstName?: string | null;
        middleName?: string | null;
        surname?: string | null;
        gender?: string | null;
        rollNumber?: string | null;
        grNumber?: string | null;
        religion?: string | null;
      } & Record<string, unknown>>,
    );

    const customReligions = await prisma.schoolReligion.findMany({
      where: { schoolId: link.schoolId },
      select: { name: true },
    });
    const used = students
      .map((student) => student.religion)
      .filter((name): name is string => Boolean(name));
    const religions = mergeReligionNames(
      customReligions.map((row) => row.name),
      used,
    );

    const rows = students.map((student) => {
      const values: Partial<Record<EditLinkField, string>> = {};
      for (const field of fields) {
        const value = student[field];
        values[field] = value == null ? "" : String(value);
      }
      return {
        id: student.id,
        rollNumber: student.rollNumber || "",
        name: [student.firstName, student.middleName, student.surname].filter(Boolean).join(" "),
        grNumber: student.grNumber || "",
        values,
      };
    });

    return mobileJson(
      {
        className: link.schoolClass.name,
        standard: link.schoolClass.standard,
        section: link.schoolClass.section,
        fields,
        fieldOrder: EDIT_LINK_FIELDS.filter((field) => fields.includes(field)),
        religions,
        students: rows,
      },
      undefined,
      origin,
    );
  } catch (error) {
    console.error("[student-edit-link students]", error);
    return mobileJson({ error: "Could not load students" }, { status: 500 }, origin);
  }
}
