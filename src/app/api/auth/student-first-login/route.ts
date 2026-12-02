import { NextRequest } from "next/server";
import { AuthError } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { completeStudentFirstLogin } from "@/lib/student-first-login";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const body = await request.json();
    const result = await completeStudentFirstLogin({
      identifier: String(body.identifier || body.grNumber || body.email || "").trim(),
      email: String(body.email || "").trim().toLowerCase(),
      schoolCode: typeof body.schoolCode === "string" ? body.schoolCode.trim().toUpperCase() : null,
      currentPassword: String(body.currentPassword || ""),
      otp: String(body.otp || ""),
      newPassword: String(body.newPassword || ""),
      confirmPassword: String(body.confirmPassword || ""),
    });
    return mobileJson(
      {
        ok: true,
        email: result.email,
        grNumber: result.grNumber,
        schoolCode: result.schoolCode,
        keepPassword: Boolean(result.keepPassword),
        message: "તમારો નવો પાસવર્ડ સેટ થઈ ગયો છે. હવે નવા પાસવર્ડથી લોગિન કરો.",
      },
      undefined,
      origin,
    );
  } catch (error) {
    if (error instanceof AuthError) {
      console.warn(
        `[student-first-login] rejected (${error.status}): ${error.message}`,
      );
      return mobileJson({ error: error.message }, { status: error.status }, origin);
    }
    console.error("Student first-login setup error:", error);
    return mobileJson(
      { error: "Unable to complete student account setup" },
      { status: 500 },
      origin,
    );
  }
}
