import { getAuthSecret } from "@/lib/env-auth";

export interface ResultVerifyPayload {
  /** School ID */
  s: string;
  /** Exam ID */
  e: string;
  /** Student ID */
  st: string;
  /** Optional Exam Term Key (for term/mid-term result cards like Std 11-12) */
  t?: string;
}

export interface ParsedResultVerifyToken {
  schoolId: string;
  examId: string;
  studentId: string;
  termKey?: string;
}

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

/**
 * Compact 128-bit HMAC signature (22 base64url chars) keeps QR codes low-density
 * so Google Lens and phone cameras can scan small printed marksheet QRs cleanly.
 */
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

export async function createResultVerifyToken(input: {
  schoolId: string;
  examId: string;
  studentId: string;
  termKey?: string | null;
}): Promise<string> {
  const clean: ResultVerifyPayload = {
    s: String(input.schoolId || "").trim(),
    e: String(input.examId || "").trim(),
    st: String(input.studentId || "").trim(),
  };
  const term = String(input.termKey || "").trim();
  if (term) clean.t = term;

  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(clean)));
  const sigB64 = await signCompactPayload(payloadB64);
  return `${payloadB64}.${sigB64}`;
}

export async function parseResultVerifyToken(
  token: string,
): Promise<ParsedResultVerifyToken | null> {
  try {
    const trimmed = String(token || "").trim();
    const dot = trimmed.indexOf(".");
    if (dot <= 0) return null;
    const payloadB64 = trimmed.slice(0, dot);
    const sigB64 = trimmed.slice(dot + 1);
    if (!payloadB64 || !sigB64 || sigB64.includes(".")) return null;

    const valid = await verifyCompactSignature(payloadB64, sigB64);
    if (!valid) return null;

    const raw = JSON.parse(fromBase64Url(payloadB64)) as Partial<ResultVerifyPayload>;
    if (!raw || typeof raw.s !== "string" || typeof raw.e !== "string" || typeof raw.st !== "string") {
      return null;
    }
    if (!raw.s || !raw.e || !raw.st) return null;

    return {
      schoolId: raw.s,
      examId: raw.e,
      studentId: raw.st,
      ...(typeof raw.t === "string" && raw.t.trim() ? { termKey: raw.t.trim() } : {}),
    };
  } catch {
    return null;
  }
}

export function resultVerifyPath(token: string): string {
  return `/verify/result/${encodeURIComponent(token)}`;
}

export function resultVerificationCode(token: string): string {
  const sig = String(token || "").split(".")[1] || token || "";
  const clean = sig.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 8);
  return `VRF-${clean || "VERIFIED"}`;
}
