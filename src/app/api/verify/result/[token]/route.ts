import { NextRequest } from "next/server";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { loadVerifiedResultByToken } from "@/lib/results/load-verified-result";
import { buildPublicVerifyUrl, extractResultVerifyToken } from "@/lib/results/qr-extract";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

/** Public + Mobile App JSON verification endpoint for physical marksheet QR tokens */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const origin = request.headers.get("origin");
  try {
    const { token: rawParam } = await context.params;
    const token = extractResultVerifyToken(rawParam);
    if (!token) {
      return mobileJson(
        {
          valid: false,
          error: "QR ટોકન ખાલી છે અથવા માન્ય નથી.",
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
          error: "આ QR કોડ અમાન્ય છે અથવા પરિણામ રેકોર્ડ ઉપલબ્ધ નથી.",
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
    console.error("GET /api/verify/result/[token] error:", error);
    return mobileJson(
      { valid: false, error: "Verification check failed" },
      { status: 500 },
      origin,
    );
  }
}
