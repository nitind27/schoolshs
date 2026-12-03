import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireStudentAuth } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

/** GET /api/student-portal/activities — student's participations + released school activities */
export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireStudentAuth();
    const type = (request.nextUrl.searchParams.get("type") || "").trim();

    const [activities, participations] = await Promise.all([
      prisma.activity.findMany({
        where: {
          schoolId: session.schoolId,
          released: true,
          ...(type && type !== "all" ? { type } : {}),
        },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: 60,
        select: {
          id: true,
          title: true,
          titleGu: true,
          type: true,
          date: true,
          academicYear: true,
          venue: true,
          description: true,
          _count: { select: { participants: true } },
        },
      }),
      prisma.activityParticipant.findMany({
        where: {
          studentId: session.studentId,
          activity: { schoolId: session.schoolId, released: true },
        },
        orderBy: { createdAt: "desc" },
        include: {
          activity: {
            select: {
              id: true,
              title: true,
              titleGu: true,
              type: true,
              date: true,
              academicYear: true,
              venue: true,
              description: true,
            },
          },
        },
      }),
    ]);

    const myActivityMap = new Map<string, string | null>();
    for (const p of participations) {
      myActivityMap.set(p.activity.id, p.note || null);
    }

    return mobileJson(
      {
        myParticipations: participations.map((p) => ({
          id: p.id,
          activityId: p.activity.id,
          title: p.activity.title,
          titleGu: p.activity.titleGu,
          type: p.activity.type,
          date: p.activity.date,
          academicYear: p.activity.academicYear,
          venue: p.activity.venue,
          description: p.activity.description,
          note: p.note,
        })),
        activities: activities.map((a) => ({
          id: a.id,
          title: a.title,
          titleGu: a.titleGu,
          type: a.type,
          date: a.date,
          academicYear: a.academicYear,
          venue: a.venue,
          description: a.description,
          participantCount: a._count.participants,
          isParticipant: myActivityMap.has(a.id),
          myNote: myActivityMap.get(a.id) ?? null,
        })),
      },
      undefined,
      origin,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("student-portal activities GET:", error);
    return mobileJson({ error: "Failed to load activities" }, { status: 500 }, origin);
  }
}
