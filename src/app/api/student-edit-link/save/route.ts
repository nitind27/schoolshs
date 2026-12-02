import { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { categoryFromCaste } from "@/lib/category-inference";
import { syncGrEntryForStudent } from "@/lib/gr-student-sync";
import { isBuiltinReligion, resolveReligionName } from "@/lib/school-religions";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import {
  editLinkValueForPrisma,
  isEditLinkField,
  readEditLinkToken,
  readStoredFields,
  sanitizeEditLinkValue,
  type EditLinkField,
} from "@/lib/student-edit-link";
import { logStudentEdits, studentAuditLabel } from "@/lib/change-log";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

function resolveParsedSaveToken(request: NextRequest, body: Record<string, unknown>) {
  const customHeader = request.headers.get("x-edit-link-token")?.trim() || "";
  const queryToken = request.nextUrl.searchParams.get("token")?.trim() || "";
  const bodyToken = String(body.linkToken || body.token || "").trim();
  const authHeader = request.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const bearerToken = match?.[1]?.trim() || "";
  for (const candidate of [customHeader, queryToken, bodyToken, bearerToken]) {
    if (!candidate) continue;
    const parsed = readEditLinkToken(candidate);
    if (parsed) return parsed;
  }
  return null;
}

async function handleSave(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const parsed = resolveParsedSaveToken(request, body);
    if (!parsed) return mobileJson({ error: "Open the link again" }, { status: 401 }, origin);

    const link = await prisma.studentEditLink.findFirst({
      where: { id: parsed.linkId, isActive: true },
    });
    if (!link) return mobileJson({ error: "This link is closed" }, { status: 401 }, origin);

    const allowed = new Set(readStoredFields(link.fieldsJson));
    const updates = Array.isArray(body.students) ? body.students : [];
    const errors: { studentId: string; error: string }[] = [];
    let updated = 0;

    for (const row of updates) {
      const studentId = String(row?.studentId || row?.id || "").trim();
      const values = row?.values && typeof row.values === "object" ? row.values : null;
      if (!studentId || !values) continue;

      const patch: Partial<Record<EditLinkField, string | number | boolean | null>> = {};
      let rowError = "";
      for (const [key, raw] of Object.entries(values as Record<string, unknown>)) {
        if (!isEditLinkField(key) || !allowed.has(key)) continue;
        const cleaned = sanitizeEditLinkValue(key, raw);
        if (!cleaned.ok) {
          rowError = cleaned.error;
          break;
        }
        const coerced = editLinkValueForPrisma(key, cleaned.value);
        if (coerced === undefined) continue;
        patch[key] = coerced;
      }
      if (rowError) {
        errors.push({ studentId, error: rowError });
        continue;
      }
      if (!Object.keys(patch).length) continue;

      if (patch.caste && allowed.has("category") && patch.category === undefined) {
        const suggested = categoryFromCaste({
          caste: String(patch.caste),
          religion: patch.religion == null ? undefined : String(patch.religion),
        });
        if (suggested) patch.category = suggested;
      }

      const existing = await prisma.student.findFirst({
        where: { id: studentId, schoolId: link.schoolId, classId: link.classId },
      });
      if (!existing) {
        errors.push({ studentId, error: "Student is not in this class" });
        continue;
      }

      const student = await prisma.student.update({
        where: { id: existing.id },
        data: patch as Prisma.StudentUpdateInput,
      });

      if (patch.religion && !isBuiltinReligion(String(patch.religion))) {
        const name = resolveReligionName(String(patch.religion));
        if (name) {
          await prisma.schoolReligion.upsert({
            where: { schoolId_name: { schoolId: link.schoolId, name } },
            update: {},
            create: { schoolId: link.schoolId, name },
          });
        }
      }

      await syncGrEntryForStudent(link.schoolId, student);
      await logStudentEdits(
        {
          userId: link.createdById || "",
          name: "Edit link",
          role: "edit_link",
          schoolId: link.schoolId,
        },
        student.id,
        studentAuditLabel(student),
        existing,
        student,
      );
      updated++;
    }

    await prisma.studentEditLink.update({
      where: { id: link.id },
      data: { lastUsedAt: new Date() },
    });

    return mobileJson({ success: errors.length === 0, updated, errors }, undefined, origin);
  } catch (error) {
    console.error("[student-edit-link save]", error);
    return mobileJson({ error: "Could not save students" }, { status: 500 }, origin);
  }
}

export async function POST(request: NextRequest) {
  return handleSave(request);
}

export async function PATCH(request: NextRequest) {
  return handleSave(request);
}
