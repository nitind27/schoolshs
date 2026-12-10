import type { NextRequest } from "next/server";

const LIVE_PUBLIC_APP_URL = "https://school.codeatinfotech.com";

export function normalizePublicOrigin(raw: string | undefined | null): string | null {
  const clean = (raw || "").trim().replace(/\/+$/, "");
  if (!clean || /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(clean)) {
    return null;
  }
  try {
    const parsed = new URL(clean);
    if (parsed.hostname.toLowerCase() === "school.codeatinfotech.com") {
      return LIVE_PUBLIC_APP_URL;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

export function resolvePublicBaseUrl(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    request.nextUrl.protocol.replace(/:$/, "") ||
    "https";

  return (
    normalizePublicOrigin(process.env.APP_URL) ||
    normalizePublicOrigin(process.env.NEXT_PUBLIC_APP_URL) ||
    normalizePublicOrigin(host ? `${proto}://${host}` : null) ||
    LIVE_PUBLIC_APP_URL
  );
}
