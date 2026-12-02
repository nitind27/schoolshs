import { NextRequest } from "next/server";
import { authenticateCredentials, CaptchaAuthError } from "@/lib/auth-login";
import { AuthError, createAuthToken } from "@/lib/auth";
import { parseLoginPayload } from "@/lib/parse-login-body";
import { isMobileRole, mobileJson, mobileOptions } from "@/lib/mobile-api";
import { AccountLockedError, loginErrorPayload } from "@/lib/login-security";
import { buildLoginContext } from "@/lib/login-geo";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");

  try {
    const payload = await parseLoginPayload(request);
    const { email, password, schoolCode, studentMode, captchaToken, captchaAnswer } = payload;

    const ctx = await buildLoginContext(
      request,
      {
        latitude: payload.latitude,
        longitude: payload.longitude,
        accuracyM: payload.accuracyM,
      },
      "mobile",
    );

    // Mobile skips multi-device web gate; captcha bypassed cleanly for verified student login only
    const result = await authenticateCredentials(email, password, ctx, {
      sessionAction: "keep_all",
      schoolCode: schoolCode || null,
      captchaToken: captchaToken || undefined,
      captchaAnswer: captchaAnswer || undefined,
      studentMode,
    });

    if (result.kind === "student_setup") {
      return mobileJson(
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
        origin,
      );
    }

    if (result.kind !== "ok") {
      return mobileJson({ error: "Login failed" }, { status: 500 }, origin);
    }

    if (!isMobileRole(result.session.role)) {
      return mobileJson(
        { error: "Mobile app supports Teacher and Student login only" },
        { status: 403 },
        origin,
      );
    }

    const token = await createAuthToken(result.session);

    return mobileJson(
      {
        user: result.session,
        token,
        expiresIn: 7 * 24 * 60 * 60,
      },
      undefined,
      origin,
    );
  } catch (error) {
    if (error instanceof CaptchaAuthError) {
      return mobileJson(
        {
          error: error.message,
          captchaRequired: Boolean(error.captchaRequired),
          captchaInvalid: Boolean(error.captchaInvalid),
        },
        { status: 400 },
        origin,
      );
    }
    if (error instanceof AuthError) {
      const errPayload = loginErrorPayload(error);
      const status = error instanceof AccountLockedError ? 423 : error.status;
      return mobileJson(errPayload, { status }, origin);
    }
    console.error("Mobile login error:", error);
    return mobileJson({ error: "Login failed" }, { status: 500 }, origin);
  }
}
