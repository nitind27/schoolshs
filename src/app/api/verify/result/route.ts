import { NextRequest } from "next/server";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { loadVerifiedResultByToken } from "@/lib/results/load-verified-result";
import { buildPublicVerifyUrl, extractResultVerifyToken } from "@/lib/results/qr-extract";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

/**
 * Verify a physical result QR directly from scanned camera string (full URL or raw token).
 * Used by Mobile App in-app QR Scanner & Web QR Checker.
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const raw =
      typeof body.qrValue === "string"
        ? body.qrValue
        : typeof body.url === "string"
          ? body.url
          : typeof body.token === "string"
            ? body.token
            : "";

    const token = extractResultVerifyToken(raw);
    if (!token) {
      return mobileJson(
        {
          valid: false,
          error: "કૃપા કરીને માન્ય રિઝલ્ટ QR કોડ સ્કેન કરો અથવા લિંક નાખો.",
        },
        { status: 400 },
        origin,
      );
    }

    const data = await loadVerifiedResultByToken(token);
    if (!data) {
      return mobileJson(
        {
          valid: false,
          token,
          verifyUrl: buildPublicVerifyUrl(token),
          error: "આ QR કોડ અમાન્ય છે અથવા પરિણામ રેકોર્ડ મળ્યો નથી.",
        },
        { status: 404 },
        origin,
      );
    }

    return mobileJson(
      {
        valid: true,
        token,
        verifyUrl: buildPublicVerifyUrl(token),
        verificationCode: data.verificationCode,
        verifiedAtIso: data.verifiedAtIso,
        data,
      },
      undefined,
      origin,
    );
  } catch (error) {
    console.error("POST /api/verify/result error:", error);
    return mobileJson(
      { valid: false, error: "Failed to verify result QR" },
      { status: 500 },
      origin,
    );
  }
}
