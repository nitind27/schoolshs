import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import {
  createReleaseUnlockToken,
  releaseCookieOptions,
  STAFF_RESULT_UNLOCK_COOKIE,
} from "@/lib/results/release-token";
import { resolveResultReleaseToken } from "@/lib/results/resolve-release-token";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const origin = request.headers.get("origin");
  try {
    const { token } = await params;
    const parsed = await resolveResultReleaseToken(token);
    if (!parsed) {
      return mobileJson(
        { error: "અમાન્ય પરિણામ લિંક / Invalid result link" },
        { status: 404 },
        origin,
      );
    }

    const body = await request.json().catch(() => ({}));
    const emailInput = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    if (!password) {
      return mobileJson(
        { error: "તમારો એપ પાસવર્ડ દાખલ કરો / Please enter your app password" },
        { status: 400 },
        origin,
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
      return mobileJson(
        { error: "તમારું એપ ઈમેલ અને પાસવર્ડ દાખલ કરો / Please enter your app email & password" },
        { status: 400 },
        origin,
      );
    }

    if (!user || !verifyPassword(password, user.passwordHash)) {
      return mobileJson(
        { error: "ખોટો ઈમેલ અથવા એપ પાસવર્ડ / Incorrect email or app password" },
        { status: 401 },
        origin,
      );
    }

    const cookieToken = await createReleaseUnlockToken({
      schoolId: parsed.schoolId,
      examId: parsed.examId,
      userId: user.id,
      role: user.role,
    });

    const response = mobileJson(
      {
        success: true,
        unlockToken: cookieToken,
        viewer: { id: user.id, name: user.name, role: user.role },
      },
      undefined,
      origin,
    );
    response.cookies.set(STAFF_RESULT_UNLOCK_COOKIE, cookieToken, releaseCookieOptions());
    return response;
  } catch (e) {
    console.error("[release-link public unlock POST]", e);
    return mobileJson({ error: "Verification failed" }, { status: 500 }, origin);
  }
}

export async function DELETE(request: NextRequest) {
  const origin = request.headers.get("origin");
  const response = mobileJson({ success: true }, undefined, origin);
  response.cookies.set(STAFF_RESULT_UNLOCK_COOKIE, "", {
    ...releaseCookieOptions(0),
    maxAge: 0,
  });
  return response;
}
