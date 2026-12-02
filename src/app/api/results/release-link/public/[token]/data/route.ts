import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { loadReleaseDashboardData } from "@/lib/results/load-release-dashboard";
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
      return NextResponse.json({ error: "Invalid result link" }, { status: 404 });
    }

    const unlockRaw = request.cookies.get(STAFF_RESULT_UNLOCK_COOKIE)?.value;
    const claims = await parseReleaseUnlockToken(unlockRaw);
    if (!claims || claims.s !== parsed.schoolId || claims.e !== parsed.examId) {
      return NextResponse.json({ error: "App password verification required" }, { status: 401 });
    }

    const user = await prisma.user.findFirst({
      where: {
        id: claims.u,
        schoolId: parsed.schoolId,
        isActive: true,
        role: { in: ["teacher", "supervisor", "school_admin", "clerk"] },
      },
      select: { id: true, name: true, role: true },
    });
    if (!user) {
      return NextResponse.json({ error: "Staff account inactive" }, { status: 401 });
    }

    const dashboard = await loadReleaseDashboardData(parsed, user);
    if (!dashboard) {
      return NextResponse.json({ error: "Released result not found" }, { status: 404 });
    }

    return NextResponse.json(dashboard);
  } catch (e) {
    console.error("[release-link public data GET]", e);
    return NextResponse.json({ error: "Failed to load dashboard data" }, { status: 500 });
  }
}
