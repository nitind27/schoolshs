import "server-only";

import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { getTeacherScope } from "@/lib/teacher-scope";
import { openEditLinkPassword, readStoredFields, type EditLinkField } from "@/lib/student-edit-link";

const LIVE_PUBLIC_APP_URL = "https://school.codeatinfotech.com";

export type ClassTeacherInfo = {
  staffId: string;
  userId: string | null;
  name: string;
  email: string | null;
  hasUserAccount: boolean;
  hasMobileApp: boolean;
};

export type EditLinkDispatchResult = {
  notifiedCount: number;
  sentTo: Array<{
    linkId: string;
    code: string;
    classId: string;
    className: string;
    teacherStaffId: string;
    teacherUserId: string;
    teacherName: string;
  }>;
  skipped: Array<{
    linkId: string;
    code: string;
    classId: string;
    className: string;
    reason: string;
  }>;
};

export function resolveEditLinkPublicOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    request.nextUrl.protocol.replace(/:$/, "") ||
    "https";

  const candidates = [
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    host ? `${proto}://${host}` : "",
  ];
  for (const raw of candidates) {
    const clean = (raw || "").trim().replace(/\/+$/, "");
    if (!clean || /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(clean)) continue;
    try {
      const parsed = new URL(clean);
      if (parsed.hostname.toLowerCase() === "school.codeatinfotech.com") {
        return LIVE_PUBLIC_APP_URL;
      }
      return `${parsed.protocol}//${parsed.host}`;
    } catch {
      /* ignore invalid candidate */
    }
  }
  return LIVE_PUBLIC_APP_URL;
}

function buildStaffFullName(staff: { firstName: string; lastName: string }): string {
  return `${staff.firstName || ""} ${staff.lastName || ""}`.trim() || "Class Teacher";
}

export async function resolveClassTeacherUserMap(
  schoolId: string,
  classIds?: string[],
): Promise<Map<string, ClassTeacherInfo | null>> {
  const [classes, staffUsers] = await Promise.all([
    prisma.schoolClass.findMany({
      where: {
        schoolId,
        ...(classIds && classIds.length ? { id: { in: classIds } } : {}),
      },
      select: {
        id: true,
        classTeacherId: true,
        classTeacher: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    }),
    prisma.user.findMany({
      where: {
        schoolId,
        isActive: true,
        role: { in: ["teacher", "supervisor", "clerk", "school_admin"] },
      },
      select: {
        id: true,
        name: true,
        email: true,
        staffId: true,
        sessions: {
          where: { channel: "mobile" },
          take: 1,
          select: { id: true },
        },
      },
    }),
  ]);

  const userByStaffId = new Map<string, (typeof staffUsers)[number]>();
  const userByEmail = new Map<string, (typeof staffUsers)[number]>();
  for (const u of staffUsers) {
    if (u.staffId) userByStaffId.set(u.staffId, u);
    if (u.email) userByEmail.set(u.email.trim().toLowerCase(), u);
  }

  const result = new Map<string, ClassTeacherInfo | null>();
  for (const cls of classes) {
    if (!cls.classTeacherId || !cls.classTeacher) {
      result.set(cls.id, null);
      continue;
    }
    const staffEmail = cls.classTeacher.email?.trim().toLowerCase() || "";
    const matchedUser =
      userByStaffId.get(cls.classTeacher.id) ||
      (staffEmail ? userByEmail.get(staffEmail) : undefined) ||
      null;

    result.set(cls.id, {
      staffId: cls.classTeacher.id,
      userId: matchedUser?.id ?? null,
      name: matchedUser?.name || buildStaffFullName(cls.classTeacher),
      email: matchedUser?.email ?? (cls.classTeacher.email || null),
      hasUserAccount: Boolean(matchedUser),
      hasMobileApp: Boolean(matchedUser && matchedUser.sessions.length > 0),
    });
  }

  return result;
}

/**
 * Class IDs a teacher can view/manage for student edit links:
 * combines timetable/marks/homeroom scope with direct classTeacher matching and received edit-link notifications.
 */
export async function findTeacherEditLinkClassIds(
  session: SessionUser & { schoolId: string },
): Promise<string[] | null> {
  if (session.role !== "teacher") return null;

  const [scope, directEmailClasses, notifiedRows] = await Promise.all([
    getTeacherScope(session),
    prisma.schoolClass.findMany({
      where: {
        schoolId: session.schoolId,
        OR: [
          ...(session.staffId ? [{ classTeacherId: session.staffId }] : []),
          { classTeacher: { email: session.email } },
        ],
      },
      select: { id: true },
    }),
    prisma.notification.findMany({
      where: {
        userId: session.userId,
        schoolId: session.schoolId,
        type: "student",
      },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: { metaJson: true },
    }),
  ]);

  const classIdSet = new Set<string>([
    ...scope.homeroomClassIds,
    ...scope.attendanceClassIds,
    ...scope.marksClassIds,
    ...directEmailClasses.map((c) => c.id),
  ]);

  for (const row of notifiedRows) {
    if (!row.metaJson) continue;
    try {
      const meta = JSON.parse(row.metaJson) as { kind?: string; classId?: string };
      if (meta?.kind === "student_edit_link" && meta.classId) {
        classIdSet.add(String(meta.classId));
      }
    } catch {
      /* ignore */
    }
  }

  return Array.from(classIdSet);
}

export async function dispatchEditLinksToClassTeachers(opts: {
  schoolId: string;
  links: Array<{
    id: string;
    code: string;
    passwordEnc: string;
    fieldsJson: unknown;
    schoolClass: {
      id: string;
      name: string;
      standard: string;
      section: string;
      academicYear: string;
    };
  }>;
  originUrl: string;
  sentByName: string;
}): Promise<EditLinkDispatchResult> {
  if (!opts.links.length) {
    return { notifiedCount: 0, sentTo: [], skipped: [] };
  }

  const classIds = Array.from(new Set(opts.links.map((l) => l.schoolClass.id)));
  const [teacherMap, settings, school] = await Promise.all([
    resolveClassTeacherUserMap(opts.schoolId, classIds),
    prisma.schoolSettings.findUnique({
      where: { schoolId: opts.schoolId },
      select: { schoolName: true },
    }),
    prisma.school.findUnique({
      where: { id: opts.schoolId },
      select: { name: true },
    }),
  ]);

  const schoolTitle = settings?.schoolName || school?.name || "School";
  const sentTo: EditLinkDispatchResult["sentTo"] = [];
  const skipped: EditLinkDispatchResult["skipped"] = [];
  const notifRows: Array<{
    userId: string;
    schoolId: string;
    type: string;
    title: string;
    body: string;
    href: string;
    metaJson: string;
  }> = [];

  for (const link of opts.links) {
    const teacher = teacherMap.get(link.schoolClass.id) ?? null;
    if (!teacher) {
      skipped.push({
        linkId: link.id,
        code: link.code,
        classId: link.schoolClass.id,
        className: link.schoolClass.name,
        reason: "વર્ગ શિક્ષક નિયુક્ત નથી",
      });
      continue;
    }
    if (!teacher.userId) {
      skipped.push({
        linkId: link.id,
        code: link.code,
        classId: link.schoolClass.id,
        className: link.schoolClass.name,
        reason: `${teacher.name} નું App/Staff લોગિન એકાઉન્ટ નથી`,
      });
      continue;
    }

    const password = openEditLinkPassword(link.passwordEnc) || "";
    const fields = readStoredFields(link.fieldsJson) as EditLinkField[];
    const path = `/student-edit/${link.code}`;
    const url = `${opts.originUrl.replace(/\/+$/, "")}${path}`;

    const title = `📋 ${link.schoolClass.name} • વિદ્યાર્થી વિગત એડિટ લિંક (${fields.length} કોલમ)`;
    const body = `${schoolTitle} (${link.schoolClass.academicYear}) • Code: ${link.code} • Password: ${password} • લિંક ખોલીને તમારા વર્ગના વિદ્યાર્થીઓની વિગતો અપડેટ કરો: ${url}`;

    notifRows.push({
      userId: teacher.userId,
      schoolId: opts.schoolId,
      type: "student",
      title,
      body,
      href: path.slice(0, 191),
      metaJson: JSON.stringify({
        kind: "student_edit_link",
        linkId: link.id,
        classId: link.schoolClass.id,
        className: link.schoolClass.name,
        standard: link.schoolClass.standard,
        section: link.schoolClass.section,
        academicYear: link.schoolClass.academicYear,
        code: link.code,
        password,
        path,
        url,
        fields,
        teacherStaffId: teacher.staffId,
        teacherUserId: teacher.userId,
        teacherName: teacher.name,
        sentBy: opts.sentByName,
      }),
    });

    sentTo.push({
      linkId: link.id,
      code: link.code,
      classId: link.schoolClass.id,
      className: link.schoolClass.name,
      teacherStaffId: teacher.staffId,
      teacherUserId: teacher.userId,
      teacherName: teacher.name,
    });
  }

  if (notifRows.length > 0) {
    await prisma.notification.createMany({ data: notifRows });
  }

  return {
    notifiedCount: notifRows.length,
    sentTo,
    skipped,
  };
}
