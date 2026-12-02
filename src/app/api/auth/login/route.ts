import { NextRequest, NextResponse } from "next/server";
import { authenticateCredentials, CaptchaAuthError } from "@/lib/auth-login";
import { AuthError, setSessionCookie } from "@/lib/auth";
import { EmailNotVerifiedError } from "@/lib/email-verification";
import { getRoleHome } from "@/lib/roles";
import { AccountLockedError, loginErrorPayload } from "@/lib/login-security";
import { buildLoginContext } from "@/lib/login-geo";
import type { SessionAction } from "@/lib/user-sessions";

function parseSessionAction(value: unknown): SessionAction | null {
  if (value === "keep_all" || value === "logout_others") return value;
  return null;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, identifier, grNumber, password, captchaToken, captchaAnswer } = body;
    const loginId = String(identifier || grNumber || email || "").trim();
    const sessionAction = parseSessionAction(body.sessionAction);
    const rememberMe = body.rememberMe === true;
    const studentMode =
      String(body.portal || "").trim().toLowerCase() === "student" ||
      body.studentMode === true ||
      Boolean(grNumber);

    const ctx = await buildLoginContext(request, body, "web");
    const schoolCode =
      typeof body.schoolCode === "string" ? body.schoolCode.trim().toUpperCase() : "";
    const result = await authenticateCredentials(loginId, password, ctx, {
      sessionAction,
      schoolCode: schoolCode || null,
      captchaToken: typeof captchaToken === "string" ? captchaToken : undefined,
      captchaAnswer: typeof captchaAnswer === "string" ? captchaAnswer : undefined,
      studentMode,
    });

    if (result.kind === "student_setup") {
      return NextResponse.json(
        {
          error:
            result.setupMode === "pin_direct"
              ? "તમારો 6-અંકનો PIN ચકાસાયો છે. આગળ વધવા તમારો નવો અંગત પાસવર્ડ સેટ કરો."
              : "Verify the OTP sent to your student email and choose a new password.",
          studentSetupRequired: true,
          setupMode: result.setupMode,
          otpSent: result.otpSent,
          user: {
            name: result.name,
            email: result.email,
            grNumber: result.grNumber ?? null,
            schoolCode: result.schoolCode ?? null,
            role: "student",
          },
        },
        { status: 403 },
      );
    }

    if (result.kind === "device_choice") {
      return NextResponse.json(
        {
          requiresDeviceChoice: true,
          sessions: result.sessions,
          user: { name: result.name, email: result.email, role: result.role },
        },
        { status: 409 },
      );
    }

    const res = NextResponse.json({
      user: result.session,
      redirect: getRoleHome(result.session.role),
      revokedOthers: result.revokedOthers,
    });
    await setSessionCookie(res, result.session, { rememberMe });
    return res;
  } catch (error) {
    if (error instanceof CaptchaAuthError) {
      return NextResponse.json(
        {
          error: error.message,
          captchaRequired: Boolean(error.captchaRequired),
          captchaInvalid: Boolean(error.captchaInvalid),
        },
        { status: 400 },
      );
    }
    if (error instanceof AuthError) {
      if (error instanceof EmailNotVerifiedError) {
        return NextResponse.json(
          { error: error.message, emailNotVerified: true },
          { status: 403 },
        );
      }
      const payload = loginErrorPayload(error);
      const status = error instanceof AccountLockedError ? 423 : error.status;
      return NextResponse.json(payload, { status });
    }
    console.error("Login error:", error);
    return NextResponse.json({ error: "Login failed" }, { status: 500 });
  }
}
