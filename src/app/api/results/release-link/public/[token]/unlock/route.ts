import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, setSessionCookie, verifyPassword } from "@/lib/auth";
import { completeSuccessfulLogin } from "@/lib/auth-login";
import { getClientIp } from "@/lib/login-security";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import {
  createReleaseUnlockToken,
  isSecureRequest,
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

    if (!emailInput && !parsed.targetUserId) {
      return mobileJson(
        { error: "તમારું એપ ઈમેલ અને પાસવર્ડ દાખલ કરો / Please enter your app email & password" },
        { status: 400 },
        origin,
      );
    }

    const user = await prisma.user.findFirst({
      where: {
        ...(emailInput ? { email: emailInput } : { id: parsed.targetUserId! }),
        schoolId: parsed.schoolId,
        isActive: true,
        role: { in: ["teacher", "supervisor", "clerk", "school_admin"] },
      },
      include: { school: true },
    });

    if (!user || !verifyPassword(password, user.passwordHash)) {
      return mobileJson(
        { error: "ખોટો ઈમેલ અથવા એપ પાસવર્ડ / Incorrect email or app password" },
        { status: 401 },
        origin,
      );
    }

    const { session: sessionUser } = await completeSuccessfulLogin(user, {
      ip: getClientIp(request),
      latitude: null,
      longitude: null,
      accuracyM: null,
      userAgent: request.headers.get("user-agent")?.slice(0, 500) || null,
      source: "web",
      geoSource: "unknown",
      city: null,
      region: null,
      country: null,
    });

    const cookieToken = await createReleaseUnlockToken({
      schoolId: parsed.schoolId,
      examId: parsed.examId,
      userId: user.id,
      role: user.role,
    });

    const secureCookie = isSecureRequest(request);
    const response = mobileJson(
      {
        success: true,
        loggedIn: true,
        unlockToken: cookieToken,
        viewer: { id: user.id, name: user.name, role: user.role },
      },
      undefined,
      origin,
    );
    await setSessionCookie(response, sessionUser, {
      rememberMe: true,
      secure: secureCookie,
    });
    response.cookies.set(
      STAFF_RESULT_UNLOCK_COOKIE,
      cookieToken,
      releaseCookieOptions(undefined, secureCookie),
    );
    return response;
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("[release-link public unlock POST]", e);
    return mobileJson({ error: "Verification failed" }, { status: 500 }, origin);
  }
}

export async function DELETE(request: NextRequest) {
  const origin = request.headers.get("origin");
  const response = mobileJson({ success: true }, undefined, origin);
  response.cookies.set(STAFF_RESULT_UNLOCK_COOKIE, "", {
    ...releaseCookieOptions(0, isSecureRequest(request)),
    maxAge: 0,
  });
  return response;
}
