const CANONICAL_VERIFY_BASE = "https://school.codeatinfotech.com/verify/result";

/**
 * Extract the result verify token from either a raw token string,
 * a full QR verify URL (`https://school.codeatinfotech.com/verify/result/<token>`),
 * a relative path (`/verify/result/<token>`), or a `?token=` query URL.
 */
export function extractResultVerifyToken(rawInput: string | null | undefined): string {
  const trimmed = (rawInput || "").trim();
  if (!trimmed) return "";

  if (trimmed.includes("/verify/result/")) {
    const after = trimmed.split("/verify/result/")[1] || "";
    const pathPart = after.split("?")[0]?.split("#")[0] || "";
    try {
      return decodeURIComponent(pathPart).trim();
    } catch {
      return pathPart.trim();
    }
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const url = new URL(trimmed);
      const qToken = url.searchParams.get("token") || url.searchParams.get("verifyToken");
      if (qToken) return qToken.trim();
      const parts = url.pathname.split("/").filter(Boolean);
      return decodeURIComponent(parts[parts.length - 1] || "").trim();
    } catch {
      return trimmed;
    }
  }

  try {
    return decodeURIComponent(trimmed).trim();
  } catch {
    return trimmed;
  }
}

export function buildPublicVerifyUrl(token: string): string {
  const clean = token.trim();
  return clean ? `${CANONICAL_VERIFY_BASE}/${encodeURIComponent(clean)}` : CANONICAL_VERIFY_BASE;
}
