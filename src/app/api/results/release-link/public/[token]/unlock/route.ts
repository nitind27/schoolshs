import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth";
import {
  createReleaseUnlockToken,
  parseResultReleaseToken,
  releaseCookieOptions,
  STAFF_RESULT_UNLOCK_COOKIE,
} from "@/lib/results/release-token";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params;
    const parsed = await parseResultReleaseToken(token);
    if (!parsed) {
      return NextResponse.json(
        { error: "અમાન્ય પરિણામ લિંક / Invalid result link" },
        { status: 404 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const emailInput = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    if (!password) {
      return NextResponse.json(
        { error: "તમારો એપ પાસવર્ડ દાખલ કરો / Please enter your app password" },
        { status: 400 },
      );
    }

    let user = null as {
      id: string;
      name: string;
      email: string;
      role: string;
      passwordHash: string;
    } | null;

    if (emailInput) {
      user = await prisma.user.findFirst({
        where: {
          email: emailInput,
          schoolId: parsed.schoolId,
          isActive: true,
          role: { in: ["teacher", "supervisor", "school_admin", "clerk"] },
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          passwordHash: true,
        },
      });
    } else if (parsed.targetUserId) {
      user = await prisma.user.findFirst({
        where: {
          id: parsed.targetUserId,
          schoolId: parsed.schoolId,
          isActive: true,
          role: { in: ["teacher", "supervisor", "school_admin", "clerk"] },
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          passwordHash: true,
        },
      });
    } else {
      return NextResponse.json(
        { error: "તમારું એપ ઈમેલ અને પાસવર્ડ દાખલ કરો / Please enter your app email & password" },
        { status: 400 },
      );
    }

    if (!user || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        { error: "ખોટો ઈમેલ અથવા એપ પાસવર્ડ / Incorrect email or app password" },
        { status: 401 },
      );
    }

    const cookieToken = await createReleaseUnlockToken({
      schoolId: parsed.schoolId,
      examId: parsed.examId,
      userId: user.id,
      role: user.role,
    });

    const response = NextResponse.json({
      success: true,
      viewer: { id: user.id, name: user.name, role: user.role },
    });
    response.cookies.set(STAFF_RESULT_UNLOCK_COOKIE, cookieToken, releaseCookieOptions());
    return response;
  } catch (e) {
    console.error("[release-link public unlock POST]", e);
    return NextResponse.json({ error: "Verification failed" }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(STAFF_RESULT_UNLOCK_COOKIE, "", {
    ...releaseCookieOptions(0),
    maxAge: 0,
  });
  return response;
}
