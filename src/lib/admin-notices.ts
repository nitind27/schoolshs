import "server-only";

import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";

export type NoticePriority = "normal" | "important" | "urgent";
export type NoticeAudience =
  | "app_teachers"
  | "all_teachers"
  | "all_staff"
  | "students"
  | "all";

export type NoticeMetaPayload = {
  kind: "admin_notice";
  noticeId: string;
  priority: NoticePriority;
  showPopup: boolean;
  audience: NoticeAudience;
  senderId: string;
  senderName: string;
  senderRole: string;
  expiresAt: string | null;
  dismissedPopupAt: string | null;
  actionUrl: string | null;
};

export type UserNoticeItem = {
  id: string;
  noticeId: string;
  title: string;
  message: string;
  priority: NoticePriority;
  showPopup: boolean;
  popupDismissed: boolean;
  isRead: boolean;
  readAt: string | null;
  senderName: string;
  senderRole: string;
  audience: NoticeAudience;
  expiresAt: string | null;
  actionUrl: string | null;
  href: string | null;
  createdAt: string;
};

export type SentNoticeSummary = {
  noticeId: string;
  title: string;
  message: string;
  priority: NoticePriority;
  showPopup: boolean;
  audience: NoticeAudience;
  senderName: string;
  expiresAt: string | null;
  actionUrl: string | null;
  createdAt: string;
  totalRecipients: number;
  readCount: number;
  acknowledgedCount: number;
};

function parseNoticeMeta(raw?: string | null): NoticeMetaPayload | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<NoticeMetaPayload>;
    if (!p || p.kind !== "admin_notice" || !p.noticeId) return null;
    return {
      kind: "admin_notice",
      noticeId: String(p.noticeId),
      priority:
        p.priority === "urgent" || p.priority === "important" ? p.priority : "normal",
      showPopup: Boolean(p.showPopup),
      audience:
        p.audience === "app_teachers" ||
        p.audience === "all_teachers" ||
        p.audience === "all_staff" ||
        p.audience === "students" ||
        p.audience === "all"
          ? p.audience
          : "all_staff",
      senderId: String(p.senderId || ""),
      senderName: String(p.senderName || "School Admin"),
      senderRole: String(p.senderRole || "school_admin"),
      expiresAt: p.expiresAt ? String(p.expiresAt) : null,
      dismissedPopupAt: p.dismissedPopupAt ? String(p.dismissedPopupAt) : null,
      actionUrl: p.actionUrl ? String(p.actionUrl) : null,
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

export async function listUserNotices(userId: string, schoolId?: string | null) {
  const rows = await prisma.notification.findMany({
    where: {
      userId,
      type: "notice",
      ...(schoolId ? { OR: [{ schoolId }, { schoolId: null }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 60,
  });

  const notices: UserNoticeItem[] = [];
  for (const row of rows) {
    const meta = parseNoticeMeta(row.metaJson);
    if (!meta) continue;
    if (isExpired(meta.expiresAt)) continue;
    notices.push({
      id: row.id,
      noticeId: meta.noticeId,
      title: row.title,
      message: row.body || "",
      priority: meta.priority,
      showPopup: meta.showPopup,
      popupDismissed: Boolean(meta.dismissedPopupAt),
      isRead: Boolean(row.readAt),
      readAt: row.readAt?.toISOString() ?? null,
      senderName: meta.senderName,
      senderRole: meta.senderRole,
      audience: meta.audience,
      expiresAt: meta.expiresAt,
      actionUrl: meta.actionUrl,
      href: row.href || meta.actionUrl || "/notices",
      createdAt: row.createdAt.toISOString(),
    });
  }

  const popupNotices = notices
    .filter((n) => n.showPopup && !n.popupDismissed)
    .sort((a, b) => {
      const diff = priorityRank(b.priority) - priorityRank(a.priority);
      if (diff !== 0) return diff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  return {
    notices,
    popupNotices,
    unreadCount: notices.filter((n) => !n.isRead).length,
  };
}

export async function listSchoolSentNotices(
  schoolId: string,
): Promise<SentNoticeSummary[]> {
  const rows = await prisma.notification.findMany({
    where: { schoolId, type: "notice" },
    orderBy: { createdAt: "desc" },
    take: 500,
    select: {
      id: true,
      title: true,
      body: true,
      metaJson: true,
      readAt: true,
      createdAt: true,
    },
  });

  const byNoticeId = new Map<string, SentNoticeSummary>();
  for (const row of rows) {
    const meta = parseNoticeMeta(row.metaJson);
    if (!meta) continue;
    const existing = byNoticeId.get(meta.noticeId);
    if (!existing) {
      byNoticeId.set(meta.noticeId, {
        noticeId: meta.noticeId,
        title: row.title,
        message: row.body || "",
        priority: meta.priority,
        showPopup: meta.showPopup,
        audience: meta.audience,
        senderName: meta.senderName,
        expiresAt: meta.expiresAt,
        actionUrl: meta.actionUrl,
        createdAt: row.createdAt.toISOString(),
        totalRecipients: 1,
        readCount: row.readAt ? 1 : 0,
        acknowledgedCount: meta.dismissedPopupAt ? 1 : 0,
      });
    } else {
      existing.totalRecipients += 1;
      if (row.readAt) existing.readCount += 1;
      if (meta.dismissedPopupAt) existing.acknowledgedCount += 1;
    }
  }

  return Array.from(byNoticeId.values()).slice(0, 40);
}

export async function createBroadcastNotice(opts: {
  schoolId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  title: string;
  message: string;
  priority: NoticePriority;
  showPopup: boolean;
  audience: NoticeAudience;
  expiresAt?: string | null;
  actionUrl?: string | null;
}) {
  const roleFilter =
    opts.audience === "students"
      ? ["student"]
      : opts.audience === "all"
        ? ["teacher", "supervisor", "clerk", "school_admin", "student"]
        : opts.audience === "all_staff"
          ? ["teacher", "supervisor", "clerk", "school_admin"]
          : ["teacher"];

  const candidates = await prisma.user.findMany({
    where: {
      schoolId: opts.schoolId,
      isActive: true,
      role: { in: roleFilter },
    },
    select: {
      id: true,
      role: true,
      sessions: {
        where: { channel: "mobile" },
        take: 1,
        select: { id: true },
      },
    },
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

  // Exclude sender only when there are other recipients so a solo admin testing sees it too
  const withoutSender = recipients.filter((u) => u.id !== opts.senderId);
  if (withoutSender.length > 0) {
    recipients = withoutSender;
  }

  if (recipients.length === 0) {
    return { noticeId: null, sentCount: 0, mobileAppTeacherCount: mobileTeachers.length };
  }

  const noticeId = randomUUID();
  const cleanUrl = opts.actionUrl?.trim() || null;
  const meta: NoticeMetaPayload = {
    kind: "admin_notice",
    noticeId,
    priority: opts.priority,
    showPopup: opts.showPopup,
    audience: opts.audience,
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
      href: cleanUrl || "/notices",
      metaJson,
    })),
  });

  return {
    noticeId,
    sentCount: recipients.length,
    mobileAppTeacherCount: mobileTeachers.length,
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
