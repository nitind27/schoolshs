import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  AuthError,
  requireSchoolAuth,
  requireStudentAuth,
} from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import {
  acknowledgeUserNotices,
  createBroadcastNotice,
  deleteBroadcastNotice,
  listSchoolSentNotices,
  listUserNotices,
  type NoticeAudience,
  type NoticePriority,
} from "@/lib/admin-notices";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

async function resolveAnyAppUser() {
  try {
    const s = await requireSchoolAuth([
      "school_admin",
      "supervisor",
      "teacher",
      "clerk",
      "ca",
      "super_admin",
    ]);
    return {
      userId: s.userId,
      schoolId: s.schoolId,
      role: s.role,
      name: s.name,
      canSend: ["school_admin", "supervisor", "clerk"].includes(s.role),
    };
  } catch (err) {
    if (err instanceof AuthError && err.status === 401) {
      throw err;
    }
    const st = await requireStudentAuth();
    return {
      userId: st.userId,
      schoolId: st.schoolId,
      role: "student" as const,
      name: st.name,
      canSend: false,
    };
  }
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const user = await resolveAnyAppUser();
    const inbox = await listUserNotices(user.userId, user.schoolId);

    if (!user.canSend || !user.schoolId) {
      return mobileJson(
        {
          ...inbox,
          canSend: false,
        },
        undefined,
        origin,
      );
    }

    const [sentNotices, counts] = await Promise.all([
      listSchoolSentNotices(user.schoolId),
      prisma.user.findMany({
        where: {
          schoolId: user.schoolId,
          isActive: true,
          role: { in: ["teacher", "supervisor", "clerk", "school_admin", "student"] },
        },
        select: {
          role: true,
          sessions: { where: { channel: "mobile" }, take: 1, select: { id: true } },
        },
      }),
    ]);

    return mobileJson(
      {
        ...inbox,
        canSend: true,
        sentNotices,
        audienceStats: {
          mobileAppTeachers: counts.filter((u) => u.role === "teacher" && u.sessions.length > 0)
            .length,
          allTeachers: counts.filter((u) => u.role === "teacher").length,
          allStaff: counts.filter((u) => u.role !== "student").length,
          students: counts.filter((u) => u.role === "student").length,
          totalUsers: counts.length,
        },
      },
      undefined,
      origin,
    );
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("[notices GET]", e);
    return mobileJson({ error: "Failed to load notices" }, { status: 500 }, origin);
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["school_admin", "supervisor", "clerk"]);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    const title = String(body.title || "").trim();
    const message = String(body.message ?? body.body ?? "").trim();
    if (!title || !message) {
      return mobileJson(
        { error: "Title and message are required" },
        { status: 400 },
        origin,
      );
    }

    const priorityRaw = String(body.priority || "normal").toLowerCase();
    const priority: NoticePriority =
      priorityRaw === "urgent" || priorityRaw === "important" ? priorityRaw : "normal";

    const audienceRaw = String(body.audience || "all_staff").toLowerCase();
    const audience: NoticeAudience =
      audienceRaw === "app_teachers" ||
      audienceRaw === "all_teachers" ||
      audienceRaw === "all_staff" ||
      audienceRaw === "students" ||
      audienceRaw === "all"
        ? audienceRaw
        : "all_staff";

    const showPopup = body.showPopup !== false;
    const expiresAtRaw = String(body.expiresAt || "").trim();
    let expiresAt: string | null = null;
    if (expiresAtRaw) {
      const parsed = new Date(
        expiresAtRaw.length === 10 ? `${expiresAtRaw}T23:59:59.999Z` : expiresAtRaw,
      );
      if (!Number.isNaN(parsed.getTime())) {
        expiresAt = parsed.toISOString();
      }
    }
    const actionUrl = String(body.actionUrl || "").trim() || null;

    const result = await createBroadcastNotice({
      schoolId: session.schoolId,
      senderId: session.userId,
      senderName: session.name || "School Admin",
      senderRole: session.role,
      title,
      message,
      priority,
      showPopup,
      audience,
      expiresAt,
      actionUrl,
    });

    if (result.sentCount === 0) {
      return mobileJson(
        { error: "No active recipients found for the selected audience" },
        { status: 400 },
        origin,
      );
    }

    return mobileJson({ success: true, ...result }, undefined, origin);
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("[notices POST]", e);
    return mobileJson({ error: "Failed to broadcast notice" }, { status: 500 }, origin);
  }
}

export async function PATCH(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const user = await resolveAnyAppUser();
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const updated = await acknowledgeUserNotices({
      userId: user.userId,
      schoolId: user.schoolId,
      id: typeof body.id === "string" ? body.id : undefined,
      noticeId: typeof body.noticeId === "string" ? body.noticeId : undefined,
      all: body.all === true,
      markRead: body.markRead !== false,
      dismissPopup: body.dismissPopup !== false,
    });
    const next = await listUserNotices(user.userId, user.schoolId);
    return mobileJson({ success: true, updated, ...next }, undefined, origin);
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("[notices PATCH]", e);
    return mobileJson({ error: "Failed to update notice status" }, { status: 500 }, origin);
  }
}

export async function DELETE(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth(["school_admin", "supervisor", "clerk"]);
    const noticeId = request.nextUrl.searchParams.get("noticeId")?.trim() || "";
    if (!noticeId) {
      return mobileJson({ error: "noticeId required" }, { status: 400 }, origin);
    }
    const deleted = await deleteBroadcastNotice(session.schoolId, noticeId);
    return mobileJson({ success: true, deleted }, undefined, origin);
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("[notices DELETE]", e);
    return mobileJson({ error: "Failed to delete notice" }, { status: 500 }, origin);
  }
}
