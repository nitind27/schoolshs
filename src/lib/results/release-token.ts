import { getAuthSecret } from "@/lib/env-auth";

export type ReleaseSemScope = "all" | "sem1" | "sem2";

export interface ResultReleasePayload {
  /** School ID */
  s: string;
  /** Exam ID */
  e: string;
  /** Optional Class ID */
  c?: string;
  /** Optional Exam Term Key (e.g. mid1, mid2, final) */
  t?: string;
  /** Optional Pragati Sem scope */
  sem?: ReleaseSemScope;
  /** Optional targeted staff/teacher User ID embedded per-notification */
  u?: string;
  /** Issued timestamp (unix seconds) */
  at: number;
}

export interface ParsedResultReleaseToken {
  schoolId: string;
  examId: string;
  classId?: string;
  termKey?: string;
  sem?: ReleaseSemScope;
  targetUserId?: string;
  issuedAt: number;
}

export interface ReleaseUnlockClaims {
  s: string; // schoolId
  e: string; // examId
  u: string; // userId
  r: string; // role
  exp: number; // unix seconds
}

export const STAFF_RESULT_UNLOCK_COOKIE = "shs_staff_result_unlock";

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): string {
  const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4 === 0 ? "" : "=".repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

function base64urlToBytes(str: string): Uint8Array {
  const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4 === 0 ? "" : "=".repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

let hmacKeyPromise: Promise<CryptoKey> | null = null;

async function getHmacKey(): Promise<CryptoKey> {
  if (!hmacKeyPromise) {
    hmacKeyPromise = crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(getAuthSecret()),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
  }
  return hmacKeyPromise;
}

async function signCompactPayload(payloadB64: string): Promise<string> {
  const key = await getHmacKey();
  const fullSig = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64)),
  );
  return toBase64Url(fullSig.slice(0, 16));
}

async function verifyCompactSignature(payloadB64: string, sigB64: string): Promise<boolean> {
  try {
    const sigBytes = base64urlToBytes(sigB64);
    if (sigBytes.length !== 16) return false;
    const key = await getHmacKey();
    const expected = new Uint8Array(
      await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64)),
    ).slice(0, 16);
    let diff = 0;
    for (let i = 0; i < 16; i += 1) {
      diff |= sigBytes[i]! ^ expected[i]!;
    }
    return diff === 0;
  } catch {
    return false;
  }
}

export async function createResultReleaseToken(input: {
  schoolId: string;
  examId: string;
  classId?: string | null;
  termKey?: string | null;
  sem?: ReleaseSemScope | null;
  targetUserId?: string | null;
}): Promise<string> {
  const clean: ResultReleasePayload = {
    s: String(input.schoolId || "").trim(),
    e: String(input.examId || "").trim(),
    at: Math.floor(Date.now() / 1000),
  };
  const c = String(input.classId || "").trim();
  const t = String(input.termKey || "").trim();
  const sem = input.sem;
  const u = String(input.targetUserId || "").trim();
  if (c) clean.c = c;
  if (t) clean.t = t;
  if (sem === "sem1" || sem === "sem2" || sem === "all") clean.sem = sem;
  if (u) clean.u = u;

  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(clean)));
  const sig = await signCompactPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

function cleanRawReleaseToken(rawToken: string): string {
  let s = String(rawToken || "").trim();
  if (!s) return "";

  // Strip full URL or /staff-result/ prefix if caller passes entire link/href
  const marker = "/staff-result/";
  const markerIdx = s.indexOf(marker);
  if (markerIdx >= 0) {
    s = s.slice(markerIdx + marker.length);
  }
  s = s.split(/[?#]/)[0]!.replace(/^\/+|\/+$/g, "").trim();

  // Safely decode up to 2 URL-encoding passes (handles %2E, %3D, %252E, etc.)
  for (let i = 0; i < 2; i += 1) {
    if (!s.includes("%")) break;
    try {
      const dec = decodeURIComponent(s);
      if (dec === s) break;
      s = dec;
    } catch {
      break;
    }
  }
  return s.trim();
}

export async function parseResultReleaseToken(
  token: string,
): Promise<ParsedResultReleaseToken | null> {
  const clean = cleanRawReleaseToken(token);
  const dot = clean.indexOf(".");
  if (dot <= 0) return null;

  const payloadB64 = clean.slice(0, dot);
  const sig = clean.slice(dot + 1);
  if (!payloadB64 || !sig) return null;

  if (!(await verifyCompactSignature(payloadB64, sig))) return null;

  try {
    const parsed = JSON.parse(fromBase64Url(payloadB64)) as Partial<ResultReleasePayload>;
    if (!parsed || typeof parsed.s !== "string" || typeof parsed.e !== "string") {
      return null;
    }
    const schoolId = parsed.s.trim();
    const examId = parsed.e.trim();
    if (!schoolId || !examId) return null;
    return {
      schoolId,
      examId,
      classId: typeof parsed.c === "string" && parsed.c.trim() ? parsed.c.trim() : undefined,
      termKey: typeof parsed.t === "string" && parsed.t.trim() ? parsed.t.trim() : undefined,
      sem:
        parsed.sem === "sem1" || parsed.sem === "sem2" || parsed.sem === "all"
          ? parsed.sem
          : undefined,
      targetUserId:
        typeof parsed.u === "string" && parsed.u.trim() ? parsed.u.trim() : undefined,
      issuedAt: Number(parsed.at) || 0,
    };
  } catch {
    return null;
  }
}

export function staffResultPath(token: string): string {
  return `/staff-result/${encodeURIComponent(token)}`;
}

export async function createReleaseUnlockToken(input: {
  schoolId: string;
  examId: string;
  userId: string;
  role: string;
  ttlSeconds?: number;
}): Promise<string> {
  const ttl = input.ttlSeconds ?? 6 * 60 * 60;
  const claims: ReleaseUnlockClaims = {
    s: input.schoolId,
    e: input.examId,
    u: input.userId,
    r: input.role,
    exp: Math.floor(Date.now() / 1000) + ttl,
  };
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(claims)));
  const sig = await signCompactPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export async function parseReleaseUnlockToken(
  token: string | null | undefined,
): Promise<ReleaseUnlockClaims | null> {
  const clean = String(token || "").trim();
  const dot = clean.indexOf(".");
  if (dot <= 0) return null;

  const payloadB64 = clean.slice(0, dot);
  const sig = clean.slice(dot + 1);
  if (!payloadB64 || !sig) return null;
  if (!(await verifyCompactSignature(payloadB64, sig))) return null;

  try {
    const claims = JSON.parse(fromBase64Url(payloadB64)) as Partial<ReleaseUnlockClaims>;
    if (
      !claims ||
      typeof claims.s !== "string" ||
      typeof claims.e !== "string" ||
      typeof claims.u !== "string" ||
      typeof claims.r !== "string" ||
      typeof claims.exp !== "number"
    ) {
      return null;
    }
    if (claims.exp < Math.floor(Date.now() / 1000)) return null;
    return claims as ReleaseUnlockClaims;
  } catch {
    return null;
  }
}

export function isSecureRequest(
  req?: { headers?: { get(name: string): string | null }; nextUrl?: { protocol?: string } },
): boolean {
  if (!req) return process.env.NODE_ENV === "production";
  const host = (
    req.headers?.get("x-forwarded-host") ||
    req.headers?.get("host") ||
    ""
  )
    .split(",")[0]
    ?.trim()
    .toLowerCase();
  if (host && /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|$)/.test(host)) {
    return false;
  }
  const proto = req.headers?.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (proto === "https") return true;
  if (proto === "http") return false;
  if (req.nextUrl?.protocol === "https:") return true;
  return process.env.NODE_ENV === "production";
}

export function releaseCookieOptions(maxAgeSec = 6 * 60 * 60, secureOverride?: boolean) {
  return {
    httpOnly: true,
    secure: secureOverride ?? process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSec,
  };
}
