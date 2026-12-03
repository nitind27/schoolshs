import "server-only";

import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import {
  normalizeNoticeCategory,
  normalizeNoticePriority,
  type NoticeMetaPayload,
} from "@/lib/admin-notices";

export type SuperNoticeAudience = "admins" | "staff" | "students" | "all";

export const SUPER_AUDIENCE_ROLES: Record<SuperNoticeAudience, string[]> = {
  admins: ["school_admin"],
  staff: ["teacher", "supervisor", "clerk", "ca"],
  students: ["student"],
  all: ["school_admin", "supervisor", "teacher", "clerk", "ca", "student"],
};

const META_AUDIENCE: Record<SuperNoticeAudience, NoticeMetaPayload["audience"]> = {
  admins: "school_admins",
  staff: "all_staff",
  students: "students",
  all: "all",
};

export function normalizeSuperAudience(raw: unknown): SuperNoticeAudience {
  const s = String(raw || "").toLowerCase();
  if (s === "admins" || s === "staff" || s === "students") return s;
  return "all";
}

export type SuperNoticeSchoolOption = {
  id: string;
  name: string;
  code: string;
  udiseCode: string | null;
  district: string | null;
  taluka: string | null;
  isActive: boolean;
};

export async function listSuperNoticeSchools(): Promise<SuperNoticeSchoolOption[]> {
  const schools = await prisma.school.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      code: true,
      udiseCode: true,
      district: true,
      taluka: true,
      isActive: true,
    },
  });
  return schools;
}

export type SendSuperNoticeInput = {
  senderId: string;
  senderName: string;
  title: string;
  message: string;
  imageUrl?: string | null;
  audience: SuperNoticeAudience;
  targetAll: boolean;
  schoolIds?: string[];
  priority?: string;
  category?: string;
  showPopup?: boolean;
  pinned?: boolean;
  expiresAt?: string | null;
};

export async function sendSuperNotice(input: SendSuperNoticeInput) {
  const schoolWhere = input.targetAll
    ? { isActive: true }
    : { isActive: true, id: { in: (input.schoolIds || []).filter(Boolean) } };

  const schools = await prisma.school.findMany({
    where: schoolWhere,
    select: { id: true, name: true, code: true, udiseCode: true },
    orderBy: { name: "asc" },
  });
  if (schools.length === 0) {
    return { ok: false as const, error: "કોઈ સક્રિય શાળા મળી નથી / No active school found" };
  }

  const roles = SUPER_AUDIENCE_ROLES[input.audience];
  const recipients = await prisma.user.findMany({
    where: {
      schoolId: { in: schools.map((s) => s.id) },
      isActive: true,
      role: { in: roles },
    },
    select: { id: true, schoolId: true },
  });
  if (recipients.length === 0) {
    return {
      ok: false as const,
      error: "પસંદ કરેલા ઓડિયન્સ માટે કોઈ યુઝર મળ્યો નથી / No recipients found for this audience",
    };
  }

  const noticeId = randomUUID();
  const meta: NoticeMetaPayload = {
    kind: "admin_notice",
    noticeId,
    priority: normalizeNoticePriority(input.priority),
    category: normalizeNoticeCategory(input.category),
    pinned: Boolean(input.pinned),
    showPopup: input.showPopup !== false,
    audience: META_AUDIENCE[input.audience],
    senderId: input.senderId,
    senderName: input.senderName || "Super Admin",
    senderRole: "super_admin",
    expiresAt: input.expiresAt || null,
    dismissedPopupAt: null,
    actionUrl: null,
    imageUrl: input.imageUrl || null,
    superNotice: true,
  };
  const metaJson = JSON.stringify(meta);

  const schoolNameById = new Map(schools.map((s) => [s.id, s.name]));
  const perSchoolCount = new Map<string, number>();
  const rows = recipients.map((u) => {
    const sid = u.schoolId || "";
    perSchoolCount.set(sid, (perSchoolCount.get(sid) || 0) + 1);
    return {
      userId: u.id,
      schoolId: sid,
      type: "notice",
      title: input.title,
      body: input.message || null,
      href: "/notices",
      metaJson,
    };
  });

  const CHUNK = 500;
  for (let i = 0; i < rows.length; i += CHUNK) {
    await prisma.notification.createMany({ data: rows.slice(i, i + CHUNK) });
  }

  const targetedSchools = schools.filter((s) => (perSchoolCount.get(s.id) || 0) > 0);
  const record = await prisma.superNotice.create({
    data: {
      noticeId,
      title: input.title,
      body: input.message || "",
      imageUrl: input.imageUrl || null,
      audience: input.audience,
      targetAll: input.targetAll,
      schoolIdsJson: input.targetAll ? null : JSON.stringify(targetedSchools.map((s) => s.id)),
      schoolNamesJson: JSON.stringify(
        targetedSchools.map((s) => ({
          id: s.id,
          name: schoolNameById.get(s.id) || s.name,
          code: s.udiseCode || s.code,
          recipients: perSchoolCount.get(s.id) || 0,
        })),
      ),
      priority: meta.priority,
      category: meta.category || "general",
      showPopup: meta.showPopup,
      pinned: meta.pinned || false,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      sentCount: recipients.length,
      createdById: input.senderId,
      createdByName: input.senderName || "Super Admin",
    },
  });

  return {
    ok: true as const,
    notice: record,
    sentCount: recipients.length,
    schoolCount: targetedSchools.length,
  };
}

export type SuperNoticeListItem = {
  id: string;
  noticeId: string;
  title: string;
  body: string;
  imageUrl: string | null;
  audience: string;
  targetAll: boolean;
  schools: Array<{ id: string; name: string; code: string; recipients: number }>;
  priority: string;
  category: string;
  showPopup: boolean;
  pinned: boolean;
  expiresAt: string | null;
  sentCount: number;
  readCount: number;
  popupSeenCount: number;
  createdByName: string | null;
  createdAt: string;
};

function safeParseSchools(raw?: string | null): SuperNoticeListItem["schools"] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.map((s) => ({
      id: String(s?.id || ""),
      name: String(s?.name || ""),
      code: String(s?.code || ""),
      recipients: Number(s?.recipients || 0),
    }));
  } catch {
    return [];
  }
}

export async function listSuperNotices(take = 60): Promise<SuperNoticeListItem[]> {
  const records = await prisma.superNotice.findMany({
    orderBy: { createdAt: "desc" },
    take,
  });
  if (records.length === 0) return [];

  const noticeIds = new Set(records.map((r) => r.noticeId));
  const oldest = records[records.length - 1].createdAt;
  const stats = new Map<string, { read: number; seen: number }>();

  const rows = await prisma.notification.findMany({
    where: { type: "notice", createdAt: { gte: new Date(oldest.getTime() - 60_000) } },
    select: { metaJson: true, readAt: true },
    orderBy: { createdAt: "desc" },
    take: 40000,
  });
  for (const row of rows) {
    if (!row.metaJson) continue;
    let meta: NoticeMetaPayload | null = null;
    try {
      const p = JSON.parse(row.metaJson) as Partial<NoticeMetaPayload>;
      if (p && p.kind === "admin_notice" && p.noticeId) meta = p as NoticeMetaPayload;
    } catch {
      meta = null;
    }
    if (!meta || !noticeIds.has(meta.noticeId)) continue;
    const s = stats.get(meta.noticeId) || { read: 0, seen: 0 };
    if (row.readAt) s.read += 1;
    if (meta.dismissedPopupAt) s.seen += 1;
    stats.set(meta.noticeId, s);
  }

  return records.map((r) => {
    const s = stats.get(r.noticeId) || { read: 0, seen: 0 };
    return {
      id: r.id,
      noticeId: r.noticeId,
      title: r.title,
      body: r.body,
      imageUrl: r.imageUrl,
      audience: r.audience,
      targetAll: r.targetAll,
      schools: safeParseSchools(r.schoolNamesJson),
      priority: r.priority,
      category: r.category,
      showPopup: r.showPopup,
      pinned: r.pinned,
      expiresAt: r.expiresAt?.toISOString() ?? null,
      sentCount: r.sentCount,
      readCount: s.read,
      popupSeenCount: s.seen,
      createdByName: r.createdByName,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

export async function deleteSuperNotice(id: string) {
  const record = await prisma.superNotice.findUnique({ where: { id } });
  if (!record) return { deletedNotices: 0, deletedCopies: 0 };

  const rows = await prisma.notification.findMany({
    where: {
      type: "notice",
      createdAt: { gte: new Date(record.createdAt.getTime() - 10 * 60_000) },
    },
    select: { id: true, metaJson: true },
    take: 50000,
  });
  const targetIds: string[] = [];
  for (const row of rows) {
    if (!row.metaJson) continue;
    try {
      const p = JSON.parse(row.metaJson) as Partial<NoticeMetaPayload>;
      if (p?.noticeId === record.noticeId) targetIds.push(row.id);
    } catch {
      /* ignore */
    }
  }

  let deletedCopies = 0;
  const CHUNK = 500;
  for (let i = 0; i < targetIds.length; i += CHUNK) {
    const res = await prisma.notification.deleteMany({
      where: { id: { in: targetIds.slice(i, i + CHUNK) } },
    });
    deletedCopies += res.count;
  }

  await prisma.superNotice.delete({ where: { id } });
  return { deletedNotices: 1, deletedCopies };
}

/** Approximate recipient estimate before sending (UI preview). */
export async function estimateSuperNoticeRecipients(
  audience: SuperNoticeAudience,
  targetAll: boolean,
  schoolIds?: string[],
) {
  const schools = await prisma.school.findMany({
    where: targetAll
      ? { isActive: true }
      : { isActive: true, id: { in: (schoolIds || []).filter(Boolean) } },
    select: { id: true },
  });
  if (schools.length === 0) return { schoolCount: 0, userCount: 0 };
  const userCount = await prisma.user.count({
    where: {
      schoolId: { in: schools.map((s) => s.id) },
      isActive: true,
      role: { in: SUPER_AUDIENCE_ROLES[audience] },
    },
  });
  return { schoolCount: schools.length, userCount };
}
