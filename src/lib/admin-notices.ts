import "server-only";

import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import {
  formatSchoolDate,
  formatSchoolDateTime,
  schoolDateKey,
} from "@/lib/school-timezone";

export type NoticePriority = "normal" | "important" | "urgent";
export type NoticeAudience =
  | "selected_staff"
  | "app_teachers"
  | "all_teachers"
  | "all_staff"
  | "school_admins"
  | "students"
  | "all";
export type NoticeCategory =
  | "general"
  | "meeting"
  | "exam"
  | "holiday"
  | "urgent_alert"
  | "administrative";

export type NoticeMetaPayload = {
  kind: "admin_notice";
  noticeId: string;
  priority: NoticePriority;
  category?: NoticeCategory;
  pinned?: boolean;
  showPopup: boolean;
  audience: NoticeAudience;
  targetUserIds?: string[];
  targetNames?: string[];
  senderId: string;
  senderName: string;
  senderRole: string;
  expiresAt: string | null;
  dismissedPopupAt: string | null;
  actionUrl: string | null;
  /** Optional attached image (served via /api/uploads/...) */
  imageUrl?: string | null;
  /** True when sent platform-wide by Super Admin */
  superNotice?: boolean;
};

export type UserNoticeItem = {
  id: string;
  noticeId: string;
  title: string;
  message: string;
  priority: NoticePriority;
  category: NoticeCategory;
  pinned: boolean;
  showPopup: boolean;
  popupDismissed: boolean;
  isRead: boolean;
  readAt: string | null;
  senderName: string;
  senderRole: string;
  audience: NoticeAudience;
  targetNames: string[];
  expiresAt: string | null;
  actionUrl: string | null;
  imageUrl: string | null;
  superNotice: boolean;
  href: string | null;
  dateKey: string;
  displayDate: string;
  displayDateTime: string;
  createdAt: string;
};

export type SentNoticeSummary = {
  noticeId: string;
  title: string;
  message: string;
  priority: NoticePriority;
  category: NoticeCategory;
  pinned: boolean;
  showPopup: boolean;
  audience: NoticeAudience;
  targetNames: string[];
  senderName: string;
  expiresAt: string | null;
  actionUrl: string | null;
  dateKey: string;
  displayDate: string;
  displayDateTime: string;
  createdAt: string;
  totalRecipients: number;
  readCount: number;
  acknowledgedCount: number;
};

export type NoticeStaffDirectoryItem = {
  id: string;
  name: string;
  email: string;
  role: string;
  designation: string | null;
  hasMobileApp: boolean;
};

export type NoticeDateGroup = {
  dateKey: string;
  displayDate: string;
  count: number;
  unreadCount: number;
};

export type NoticeFilterOptions = {
  date?: string;
  from?: string;
  to?: string;
  priority?: NoticePriority | "all";
  category?: NoticeCategory | "all";
  status?: "unread" | "read" | "all";
  q?: string;
  includeExpired?: boolean;
  take?: number;
};

const VALID_AUDIENCES = new Set<NoticeAudience>([
  "selected_staff",
  "app_teachers",
  "all_teachers",
  "all_staff",
  "school_admins",
  "students",
  "all",
]);

const VALID_CATEGORIES = new Set<NoticeCategory>([
  "general",
  "meeting",
  "exam",
  "holiday",
  "urgent_alert",
  "administrative",
]);

export function normalizeNoticePriority(raw: unknown): NoticePriority {
  const s = String(raw || "").toLowerCase();
  if (s === "urgent" || s === "important") return s;
  return "normal";
}

export function normalizeNoticeAudience(raw: unknown): NoticeAudience {
  const s = String(raw || "").toLowerCase() as NoticeAudience;
  return VALID_AUDIENCES.has(s) ? s : "all_staff";
}

export function normalizeNoticeCategory(raw: unknown): NoticeCategory {
  const s = String(raw || "").toLowerCase() as NoticeCategory;
  return VALID_CATEGORIES.has(s) ? s : "general";
}

export function normalizeDateParam(raw: unknown): string | undefined {
  const s = String(raw || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
}

function parseNoticeMeta(raw?: string | null): NoticeMetaPayload | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<NoticeMetaPayload>;
    if (!p || p.kind !== "admin_notice" || !p.noticeId) return null;
    return {
      kind: "admin_notice",
      noticeId: String(p.noticeId),
      priority: normalizeNoticePriority(p.priority),
      category: normalizeNoticeCategory(p.category),
      pinned: Boolean(p.pinned),
      showPopup: Boolean(p.showPopup),
      audience: normalizeNoticeAudience(p.audience),
      targetUserIds: Array.isArray(p.targetUserIds)
        ? p.targetUserIds.map((v) => String(v))
        : undefined,
      targetNames: Array.isArray(p.targetNames)
        ? p.targetNames.map((v) => String(v))
        : undefined,
      senderId: String(p.senderId || ""),
      senderName: String(p.senderName || "School Admin"),
      senderRole: String(p.senderRole || "school_admin"),
      expiresAt: p.expiresAt ? String(p.expiresAt) : null,
      dismissedPopupAt: p.dismissedPopupAt ? String(p.dismissedPopupAt) : null,
      actionUrl: p.actionUrl ? String(p.actionUrl) : null,
      imageUrl: p.imageUrl ? String(p.imageUrl) : null,
      superNotice: Boolean(p.superNotice),
    };
  } catch {
    return null;
  }
}

function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const ts = new Date(expiresAt).getTime();
  return Number.isFinite(ts) && ts < Date.now();
}

function priorityRank(p: NoticePriority): number {
  if (p === "urgent") return 3;
  if (p === "important") return 2;
  return 1;
}

function matchesDateRange(dateKey: string, filters?: NoticeFilterOptions): boolean {
  if (!filters) return true;
  if (filters.date && dateKey !== filters.date) return false;
  if (filters.from && dateKey < filters.from) return false;
  if (filters.to && dateKey > filters.to) return false;
  return true;
}

function matchesQuery(
  fields: Array<string | null | undefined>,
  q?: string,
): boolean {
  const needle = q?.trim().toLowerCase();
  if (!needle) return true;
  return fields.some((f) => (f || "").toLowerCase().includes(needle));
}

export async function listUserNotices(
  userId: string,
  schoolId?: string | null,
  filters?: NoticeFilterOptions,
) {
  const take = Math.min(300, Math.max(20, filters?.take ?? 150));
  const rows = await prisma.notification.findMany({
    where: {
      userId,
      type: "notice",
      ...(schoolId ? { OR: [{ schoolId }, { schoolId: null }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take,
  });

  const activeItems: UserNoticeItem[] = [];
  for (const row of rows) {
    const meta = parseNoticeMeta(row.metaJson);
    if (!meta) continue;
    const expired = isExpired(meta.expiresAt);
    if (expired && !filters?.includeExpired) continue;

    const dateKey = schoolDateKey(row.createdAt);
    activeItems.push({
      id: row.id,
      noticeId: meta.noticeId,
      title: row.title,
      message: row.body || "",
      priority: meta.priority,
      category: meta.category || "general",
      pinned: Boolean(meta.pinned),
      showPopup: meta.showPopup,
      popupDismissed: Boolean(meta.dismissedPopupAt),
      isRead: Boolean(row.readAt),
      readAt: row.readAt?.toISOString() ?? null,
      senderName: meta.senderName,
      senderRole: meta.senderRole,
      audience: meta.audience,
      targetNames: meta.targetNames || [],
      expiresAt: meta.expiresAt,
      actionUrl: meta.actionUrl,
      imageUrl: meta.imageUrl || null,
      superNotice: Boolean(meta.superNotice),
      href: row.href || meta.actionUrl || "/notices",
      dateKey,
      displayDate: formatSchoolDate(row.createdAt),
      displayDateTime: formatSchoolDateTime(row.createdAt),
      createdAt: row.createdAt.toISOString(),
    });
  }

  // Startup popup notices are always computed from active non-expired un-dismissed rows
  const popupNotices = activeItems
    .filter((n) => !isExpired(n.expiresAt) && n.showPopup && !n.popupDismissed)
    .sort((a, b) => {
      const diff = priorityRank(b.priority) - priorityRank(a.priority);
      if (diff !== 0) return diff;
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  const dateGroupMap = new Map<string, NoticeDateGroup>();
  for (const item of activeItems) {
    const existing = dateGroupMap.get(item.dateKey);
    if (!existing) {
      dateGroupMap.set(item.dateKey, {
        dateKey: item.dateKey,
        displayDate: item.displayDate,
        count: 1,
        unreadCount: item.isRead ? 0 : 1,
      });
    } else {
      existing.count += 1;
      if (!item.isRead) existing.unreadCount += 1;
    }
  }

  const filteredNotices = activeItems
    .filter((item) => {
      if (!matchesDateRange(item.dateKey, filters)) return false;
      if (filters?.priority && filters.priority !== "all" && item.priority !== filters.priority) {
        return false;
      }
      if (filters?.category && filters.category !== "all" && item.category !== filters.category) {
        return false;
      }
      if (filters?.status === "unread" && item.isRead) return false;
      if (filters?.status === "read" && !item.isRead) return false;
      if (!matchesQuery([item.title, item.message, item.senderName, ...item.targetNames], filters?.q)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  return {
    notices: filteredNotices,
    popupNotices,
    unreadCount: activeItems.filter((n) => !n.isRead).length,
    totalActiveCount: activeItems.length,
    dateGroups: Array.from(dateGroupMap.values()).sort((a, b) =>
      b.dateKey.localeCompare(a.dateKey),
    ),
  };
}

export async function listSchoolSentNotices(
  schoolId: string,
  filters?: NoticeFilterOptions,
): Promise<SentNoticeSummary[]> {
  const rows = await prisma.notification.findMany({
    where: { schoolId, type: "notice" },
    orderBy: { createdAt: "desc" },
    take: 600,
    select: {
      id: true,
      title: true,
      body: true,
      metaJson: true,
      readAt: true,
      createdAt: true,
      user: { select: { name: true } },
    },
  });

  const byNoticeId = new Map<string, SentNoticeSummary>();
  for (const row of rows) {
    const meta = parseNoticeMeta(row.metaJson);
    if (!meta) continue;
    const existing = byNoticeId.get(meta.noticeId);
    if (!existing) {
      const dateKey = schoolDateKey(row.createdAt);
      byNoticeId.set(meta.noticeId, {
        noticeId: meta.noticeId,
        title: row.title,
        message: row.body || "",
        priority: meta.priority,
        category: meta.category || "general",
        pinned: Boolean(meta.pinned),
        showPopup: meta.showPopup,
        audience: meta.audience,
        targetNames: meta.targetNames?.length
          ? [...meta.targetNames]
          : row.user?.name
            ? [row.user.name]
            : [],
        senderName: meta.senderName,
        expiresAt: meta.expiresAt,
        actionUrl: meta.actionUrl,
        dateKey,
        displayDate: formatSchoolDate(row.createdAt),
        displayDateTime: formatSchoolDateTime(row.createdAt),
        createdAt: row.createdAt.toISOString(),
        totalRecipients: 1,
        readCount: row.readAt ? 1 : 0,
        acknowledgedCount: meta.dismissedPopupAt ? 1 : 0,
      });
    } else {
      existing.totalRecipients += 1;
      if (row.readAt) existing.readCount += 1;
      if (meta.dismissedPopupAt) existing.acknowledgedCount += 1;
      if (!meta.targetNames?.length && row.user?.name && existing.targetNames.length < 10) {
        existing.targetNames.push(row.user.name);
      }
    }
  }

  return Array.from(byNoticeId.values())
    .filter((item) => {
      if (!matchesDateRange(item.dateKey, filters)) return false;
      if (filters?.priority && filters.priority !== "all" && item.priority !== filters.priority) {
        return false;
      }
      if (filters?.category && filters.category !== "all" && item.category !== filters.category) {
        return false;
      }
      if (!matchesQuery([item.title, item.message, item.senderName, ...item.targetNames], filters?.q)) {
        return false;
      }
      return true;
    })
    .slice(0, 60);
}

export async function listNoticeStaffDirectory(
  schoolId: string,
): Promise<NoticeStaffDirectoryItem[]> {
  const users = await prisma.user.findMany({
    where: {
      schoolId,
      isActive: true,
      role: { in: ["teacher", "supervisor", "clerk", "school_admin"] },
    },
    orderBy: [{ role: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      staff: { select: { designation: true } },
      sessions: {
        where: { channel: "mobile" },
        take: 1,
        select: { id: true },
      },
    },
  });

  return users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    designation: u.staff?.designation ?? null,
    hasMobileApp: u.sessions.length > 0,
  }));
}

export async function createBroadcastNotice(opts: {
  schoolId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  title: string;
  message: string;
  priority: NoticePriority;
  category?: NoticeCategory;
  pinned?: boolean;
  showPopup: boolean;
  audience: NoticeAudience;
  targetUserIds?: string[];
  expiresAt?: string | null;
  actionUrl?: string | null;
}) {
  const cleanTargetIds = Array.from(
    new Set((opts.targetUserIds || []).map((id) => id.trim()).filter(Boolean)),
  );

  const roleFilter =
    opts.audience === "students"
      ? ["student"]
      : opts.audience === "school_admins"
        ? ["school_admin"]
        : opts.audience === "all"
          ? ["teacher", "supervisor", "clerk", "school_admin", "student"]
          : opts.audience === "all_staff" || opts.audience === "selected_staff"
            ? ["teacher", "supervisor", "clerk", "school_admin"]
            : ["teacher"];

  const candidates = await prisma.user.findMany({
    where: {
      schoolId: opts.schoolId,
      isActive: true,
      role: { in: roleFilter },
      ...(opts.audience === "selected_staff"
        ? { id: { in: cleanTargetIds.length ? cleanTargetIds : ["__none__"] } }
        : {}),
    },
    select: {
      id: true,
      name: true,
      role: true,
      sessions: {
        where: { channel: "mobile" },
        take: 1,
        select: { id: true },
      },
    },
    orderBy: { name: "asc" },
  });

  const mobileTeachers = candidates.filter(
    (u) => u.role === "teacher" && u.sessions.length > 0,
  );

  let recipients =
    opts.audience === "app_teachers"
      ? mobileTeachers.length > 0
        ? mobileTeachers
        : candidates
      : candidates;

  // Exclude sender on broadcasts when there are other recipients; allow explicit self-selection for testing
  if (opts.audience !== "selected_staff") {
    const withoutSender = recipients.filter((u) => u.id !== opts.senderId);
    if (withoutSender.length > 0) {
      recipients = withoutSender;
    }
  }

  if (recipients.length === 0) {
    return {
      noticeId: null,
      sentCount: 0,
      mobileAppTeacherCount: mobileTeachers.length,
      targetNames: [] as string[],
    };
  }

  const noticeId = randomUUID();
  const cleanUrl = opts.actionUrl?.trim() || null;
  const targetNames =
    opts.audience === "selected_staff"
      ? recipients.map((u) => u.name).slice(0, 25)
      : undefined;

  const meta: NoticeMetaPayload = {
    kind: "admin_notice",
    noticeId,
    priority: opts.priority,
    category: opts.category || "general",
    pinned: Boolean(opts.pinned),
    showPopup: opts.showPopup,
    audience: opts.audience,
    targetUserIds:
      opts.audience === "selected_staff" ? recipients.map((u) => u.id) : undefined,
    targetNames,
    senderId: opts.senderId,
    senderName: opts.senderName,
    senderRole: opts.senderRole,
    expiresAt: opts.expiresAt || null,
    dismissedPopupAt: null,
    actionUrl: cleanUrl,
  };
  const metaJson = JSON.stringify(meta);

  await prisma.notification.createMany({
    data: recipients.map((u) => ({
      userId: u.id,
      schoolId: opts.schoolId,
      type: "notice",
      title: opts.title,
      body: opts.message,
      href: (cleanUrl || "/notices").slice(0, 191),
      metaJson,
    })),
  });

  return {
    noticeId,
    sentCount: recipients.length,
    mobileAppTeacherCount: mobileTeachers.length,
    targetNames: targetNames || [],
  };
}

export async function acknowledgeUserNotices(opts: {
  userId: string;
  schoolId?: string | null;
  id?: string;
  noticeId?: string;
  all?: boolean;
  markRead?: boolean;
  dismissPopup?: boolean;
}) {
  const rows = await prisma.notification.findMany({
    where: {
      userId: opts.userId,
      type: "notice",
      ...(opts.id ? { id: opts.id } : {}),
      ...(opts.schoolId ? { OR: [{ schoolId: opts.schoolId }, { schoolId: null }] } : {}),
    },
    select: { id: true, readAt: true, metaJson: true },
  });

  const now = new Date();
  const nowIso = now.toISOString();
  let updated = 0;

  for (const row of rows) {
    const meta = parseNoticeMeta(row.metaJson);
    if (!meta) continue;
    if (!opts.all && !opts.id && opts.noticeId && meta.noticeId !== opts.noticeId) {
      continue;
    }

    const nextMeta: NoticeMetaPayload = {
      ...meta,
      dismissedPopupAt:
        opts.dismissPopup !== false
          ? meta.dismissedPopupAt || nowIso
          : meta.dismissedPopupAt,
    };

    await prisma.notification.update({
      where: { id: row.id },
      data: {
        readAt: opts.markRead !== false ? row.readAt ?? now : row.readAt,
        metaJson: JSON.stringify(nextMeta),
      },
    });
    updated += 1;
  }

  return updated;
}

export async function deleteBroadcastNotice(schoolId: string, noticeId: string) {
  const rows = await prisma.notification.findMany({
    where: { schoolId, type: "notice" },
    select: { id: true, metaJson: true },
  });
  const targetIds = rows
    .filter((r) => parseNoticeMeta(r.metaJson)?.noticeId === noticeId)
    .map((r) => r.id);
  if (!targetIds.length) return 0;
  const res = await prisma.notification.deleteMany({
    where: { id: { in: targetIds } },
  });
  return res.count;
}
