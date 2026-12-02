import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import {
  dispatchEditLinksToClassTeachers,
  findTeacherEditLinkClassIds,
  resolveEditLinkPublicOrigin,
} from "@/lib/edit-link-notifications";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

const linkInclude = {
  schoolClass: {
    select: { id: true, name: true, standard: true, section: true, academicYear: true },
  },
} as const;

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["school_admin", "supervisor", "clerk", "teacher"]);
    const scopedClassIds = await findTeacherEditLinkClassIds(session);

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const rawIds = Array.isArray(body.linkIds)
      ? body.linkIds.map((v) => String(v || "").trim()).filter(Boolean)
      : [];
    const singleId = typeof body.linkId === "string" ? body.linkId.trim() : "";
    const targetIds = Array.from(new Set(rawIds.length ? rawIds : singleId ? [singleId] : []));
    const allActive = body.allActive === true;

    if (!targetIds.length && !allActive) {
      return mobileJson(
        { error: "linkId, linkIds, or allActive=true is required" },
        { status: 400 },
        origin,
      );
    }

    const links = await prisma.studentEditLink.findMany({
      where: {
        schoolId: session.schoolId,
        isActive: true,
        ...(targetIds.length ? { id: { in: targetIds } } : {}),
        ...(scopedClassIds
          ? { classId: { in: scopedClassIds.length ? scopedClassIds : ["__none__"] } }
          : {}),
      },
      include: linkInclude,
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    if (!links.length) {
      return mobileJson(
        { error: "No active edit links found to send" },
        { status: 404 },
        origin,
      );
    }

    const dispatch = await dispatchEditLinksToClassTeachers({
      schoolId: session.schoolId,
      links,
      originUrl: resolveEditLinkPublicOrigin(request),
      sentByName: session.name || "School Admin",
    });

    return mobileJson(
      {
        success: true,
        ...dispatch,
      },
      undefined,
      origin,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("[edit-links notify POST]", error);
    return mobileJson(
      { error: "Failed to notify class teachers" },
      { status: 500 },
      origin,
    );
  }
}
