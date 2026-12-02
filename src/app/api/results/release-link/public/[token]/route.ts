import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { loadReleaseHeaderInfo } from "@/lib/results/load-release-dashboard";
import {
  parseReleaseUnlockToken,
  parseResultReleaseToken,
  STAFF_RESULT_UNLOCK_COOKIE,
} from "@/lib/results/release-token";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params;
    const parsed = await parseResultReleaseToken(token);
    if (!parsed) {
      return NextResponse.json({ error: "Invalid or expired result link" }, { status: 404 });
    }

    const header = await loadReleaseHeaderInfo(parsed);
    if (!header) {
      return NextResponse.json({ error: "Exam result link not found" }, { status: 404 });
    }

    const unlockRaw = request.cookies.get(STAFF_RESULT_UNLOCK_COOKIE)?.value;
    const claims = await parseReleaseUnlockToken(unlockRaw);
    let viewer: { id: string; name: string; role: string } | null = null;
    if (claims && claims.s === parsed.schoolId && claims.e === parsed.examId) {
      const user = await prisma.user.findFirst({
        where: {
          id: claims.u,
          schoolId: parsed.schoolId,
          isActive: true,
          role: { in: ["teacher", "supervisor", "school_admin", "clerk"] },
        },
        select: { id: true, name: true, role: true },
      });
      if (user) viewer = user;
    }

    return NextResponse.json({
      unlocked: Boolean(viewer),
      viewer,
      header,
    });
  } catch (e) {
    console.error("[release-link public header GET]", e);
    return NextResponse.json({ error: "Failed to load release link" }, { status: 500 });
  }
}
