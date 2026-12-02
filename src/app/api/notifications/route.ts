import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  AuthError,
  requireSchoolAuth,
  requireStudentAuth,
} from "@/lib/auth";
import {
  buildNotificationFeed,
  markNotificationsRead,
} from "@/lib/notifications";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import type { UserRole } from "@/lib/roles";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

async function resolveNotificationUser() {
  try {
    return await requireSchoolAuth([
      "school_admin",
      "supervisor",
      "teacher",
      "clerk",
      "ca",
      "super_admin",
    ]);
  } catch (err) {
    if (err instanceof AuthError && err.status === 401) {
      throw err;
    }
    const st = await requireStudentAuth();
    return {
      userId: st.userId,
      schoolId: st.schoolId,
      role: "student" as UserRole,
    };
  }
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await resolveNotificationUser();
    const take = Math.min(
      40,
      Math.max(5, parseInt(request.nextUrl.searchParams.get("take") || "20", 10) || 20),
    );
    if (request.nextUrl.searchParams.get("kind") === "deactivation") {
      const rows = await prisma.notification.findMany({
        where: {
          userId: session.userId,
          schoolId: session.schoolId,
          type: "student",
          title: "Student deactivated",
        },
        orderBy: { createdAt: "desc" },
        take,
        select: { id: true, title: true, body: true, href: true, createdAt: true },
      });
      return mobileJson(
        {
          items: rows.map((row) => ({
            id: row.id,
            title: row.title,
            body: row.body,
            href: row.href,
            createdAt: row.createdAt.toISOString(),
          })),
        },
        undefined,
        origin,
      );
    }
    const feed = await buildNotificationFeed(session.userId, session.role as UserRole, {
      take,
      schoolId: session.schoolId,
    });
    return mobileJson(feed, undefined, origin);
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("[notifications GET]", e);
    return mobileJson({ error: "Failed" }, { status: 500 }, origin);
  }
}

/** Mark notifications as read. Body: { ids?: string[], all?: boolean } */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await resolveNotificationUser();
    const body = await request.json().catch(() => ({}));
    const ids = Array.isArray(body.ids) ? (body.ids as string[]).filter(Boolean) : undefined;
    const all = body.all === true;

    if (!all && (!ids || !ids.length)) {
      return mobileJson({ error: "ids or all required" }, { status: 400 }, origin);
    }

    const count = await markNotificationsRead(session.userId, all ? undefined : ids);
    const feed = await buildNotificationFeed(session.userId, session.role as UserRole, {
      schoolId: session.schoolId,
    });
    return mobileJson({ success: true, marked: count, ...feed }, undefined, origin);
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("[notifications POST]", e);
    return mobileJson({ error: "Failed" }, { status: 500 }, origin);
  }
}
