import { getAuthSecret } from "@/lib/env-auth";

export type StudentResultSemScope = "all" | "sem1" | "sem2";

export interface StudentResultViewPayload {
  /** School ID */
  s: string;
  /** Student ID */
  st: string;
  /** Exam ID */
  e: string;
  /** Optional Exam Term Key (e.g. mid1, mid2, final) */
  t?: string;
  /** Optional Pragati Sem scope */
  sem?: StudentResultSemScope;
  /** Purpose marker ("sr" = student result view) */
  p: "sr";
  /** Issued timestamp (unix seconds) */
  at: number;
}

export interface ParsedStudentResultToken {
  schoolId: string;
  studentId: string;
  examId: string;
  termKey?: string;
  sem?: StudentResultSemScope;
  issuedAt: number;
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

export async function createStudentResultToken(input: {
  schoolId: string;
  studentId: string;
  examId: string;
  termKey?: string | null;
  sem?: StudentResultSemScope | null;
}): Promise<string> {
  const clean: StudentResultViewPayload = {
    s: String(input.schoolId || "").trim(),
    st: String(input.studentId || "").trim(),
    e: String(input.examId || "").trim(),
    p: "sr",
    at: Math.floor(Date.now() / 1000),
  };
  const t = String(input.termKey || "").trim();
  if (t) clean.t = t;
  if (input.sem === "sem1" || input.sem === "sem2" || input.sem === "all") {
    clean.sem = input.sem;
  }

  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(clean)));
  const sigB64 = await signCompactPayload(payloadB64);
  return `${payloadB64}.${sigB64}`;
}

function cleanRawToken(rawToken: string): string {
  let s = String(rawToken || "").trim();
  if (!s) return "";

  const marker = "/student-result/";
  const idx = s.indexOf(marker);
  if (idx >= 0) {
    s = s.slice(idx + marker.length);
  }
  s = s.split(/[?#]/)[0]!.replace(/^\/+|\/+$/g, "").trim();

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

export async function parseStudentResultToken(
  token: string,
): Promise<ParsedStudentResultToken | null> {
  try {
    const clean = cleanRawToken(token);
    const dot = clean.indexOf(".");
    if (dot <= 0) return null;
    const payloadB64 = clean.slice(0, dot);
    const sigB64 = clean.slice(dot + 1);
    if (!payloadB64 || !sigB64 || sigB64.includes(".")) return null;

    const valid = await verifyCompactSignature(payloadB64, sigB64);
    if (!valid) return null;

    const raw = JSON.parse(fromBase64Url(payloadB64)) as Partial<StudentResultViewPayload>;
    if (
      !raw ||
      raw.p !== "sr" ||
      typeof raw.s !== "string" ||
      typeof raw.st !== "string" ||
      typeof raw.e !== "string"
    ) {
      return null;
    }
    const schoolId = raw.s.trim();
    const studentId = raw.st.trim();
    const examId = raw.e.trim();
    if (!schoolId || !studentId || !examId) return null;

    const sem =
      raw.sem === "sem1" || raw.sem === "sem2" || raw.sem === "all"
        ? raw.sem
        : undefined;

    return {
      schoolId,
      studentId,
      examId,
      termKey: typeof raw.t === "string" && raw.t.trim() ? raw.t.trim() : undefined,
      sem,
      issuedAt: typeof raw.at === "number" ? raw.at : 0,
    };
  } catch {
    return null;
  }
}

export function studentResultPath(token: string): string {
  return `/student-result/${encodeURIComponent(token)}`;
}
