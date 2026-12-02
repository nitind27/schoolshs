import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import {
  dispatchEditLinksToClassTeachers,
  findTeacherEditLinkClassIds,
  resolveClassTeacherUserMap,
  resolveEditLinkPublicOrigin,
} from "@/lib/edit-link-notifications";
import {
  cleanEditLinkFields,
  formatStoredEditLink,
  generateEditLinkPassword,
  sealEditLinkPassword,
} from "@/lib/student-edit-link";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

type RouteParams = { params: Promise<{ id: string }> };

const linkInclude = {
  schoolClass: {
    select: { id: true, name: true, standard: true, section: true, academicYear: true },
  },
} as const;

async function assertTeacherOwnsLinkClass(
  session: Awaited<ReturnType<typeof requireSchoolAuth>>,
  classId: string,
) {
  const allowed = await findTeacherEditLinkClassIds(session);
  if (allowed && !allowed.includes(classId)) {
    throw new AuthError("You can only manage edit links for your own classes", 403);
  }
}

async function enrichLinkWithTeacher(
  schoolId: string,
  row: Parameters<typeof formatStoredEditLink>[0] & { classId: string },
) {
  const map = await resolveClassTeacherUserMap(schoolId, [row.classId]);
  return {
    ...formatStoredEditLink(row),
    classTeacher: map.get(row.classId) ?? null,
  };
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["school_admin", "supervisor", "clerk", "teacher"]);
    const { id } = await params;
    const existing = await prisma.studentEditLink.findFirst({
      where: { id, schoolId: session.schoolId },
      select: { id: true, classId: true },
    });
    if (!existing) return mobileJson({ error: "Link not found" }, { status: 404 }, origin);
    await assertTeacherOwnsLinkClass(session, existing.classId);

    let body: Record<string, unknown> = {};
    try {
      const text = await request.text();
      if (text) body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      body = {};
    }

    if (body.action === "reset_password") {
      const nextPassword = generateEditLinkPassword();
      const updated = await prisma.studentEditLink.update({
        where: { id },
        data: { passwordEnc: sealEditLinkPassword(nextPassword) },
        include: linkInclude,
      });
      const dispatchSummary =
        body.notifyTeacher === true && updated.isActive
          ? await dispatchEditLinksToClassTeachers({
              schoolId: session.schoolId,
              links: [updated],
              originUrl: resolveEditLinkPublicOrigin(request),
              sentByName: session.name || "School Admin",
            })
          : null;
      return mobileJson(
        {
          success: true,
          link: await enrichLinkWithTeacher(session.schoolId, updated),
          dispatchSummary,
        },
        undefined,
        origin,
      );
    }

    if (typeof body.isActive === "boolean") {
      const updated = await prisma.studentEditLink.update({
        where: { id },
        data: { isActive: body.isActive },
        include: linkInclude,
      });
      return mobileJson(
        { success: true, link: await enrichLinkWithTeacher(session.schoolId, updated) },
        undefined,
        origin,
      );
    }

    if (Array.isArray(body.fields)) {
      const fields = cleanEditLinkFields(body.fields);
      if (!fields.length) {
        return mobileJson({ error: "Select at least one field" }, { status: 400 }, origin);
      }
      const updated = await prisma.studentEditLink.update({
        where: { id },
        data: { fieldsJson: fields },
        include: linkInclude,
      });
      return mobileJson(
        { success: true, link: await enrichLinkWithTeacher(session.schoolId, updated) },
        undefined,
        origin,
      );
    }

    const updated = await prisma.studentEditLink.update({
      where: { id },
      data: { isActive: false },
      include: linkInclude,
    });
    return mobileJson(
      { success: true, link: await enrichLinkWithTeacher(session.schoolId, updated) },
      undefined,
      origin,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("[edit-links PATCH]", error);
    return mobileJson({ error: "Failed to update link" }, { status: 500 }, origin);
  }
}

export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["school_admin", "supervisor", "clerk", "teacher"]);
    const { id } = await params;
    const existing = await prisma.studentEditLink.findFirst({
      where: { id, schoolId: session.schoolId },
      select: { id: true, classId: true },
    });
    if (!existing) return mobileJson({ error: "Link not found" }, { status: 404 }, origin);
    await assertTeacherOwnsLinkClass(session, existing.classId);
    await prisma.studentEditLink.delete({ where: { id } });
    return mobileJson({ success: true }, undefined, origin);
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("[edit-links DELETE]", error);
    return mobileJson({ error: "Failed to delete link" }, { status: 500 }, origin);
  }
}
