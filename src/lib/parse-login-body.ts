import { NextRequest } from "next/server";
import { AuthError } from "@/lib/auth";

export type LoginPayload = {
  email: string;
  password: string;
  schoolCode?: string;
  studentMode?: boolean;
  captchaToken: string;
  captchaAnswer: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracyM?: number | null;
};

function pickEmail(source: Record<string, unknown>): string {
  const value =
    source.identifier ??
    source.grNumber ??
    source.gr ??
    source.email ??
    source.username ??
    source.login ??
    source.user ??
    source.mobile ??
    "";
  return String(value).trim();
}

function pickSchoolCode(source: Record<string, unknown>): string {
  const value = source.schoolCode ?? source.school_code ?? "";
  return String(value).trim().toUpperCase();
}

function pickPassword(source: Record<string, unknown>): string {
  return String(source.password ?? source.pass ?? "").trim();
}

function pickCaptcha(source: Record<string, unknown>) {
  return {
    captchaToken: String(source.captchaToken ?? source.captcha_token ?? "").trim(),
    captchaAnswer: String(source.captchaAnswer ?? source.captcha ?? source.captcha_code ?? "")
      .trim()
      .toUpperCase(),
  };
}

function pickCoord(source: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    if (source[key] === undefined || source[key] === null || source[key] === "") continue;
    const n = Number(source[key]);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function fromRecord(source: Record<string, unknown>): LoginPayload {
  const captcha = pickCaptcha(source);
  const portal = String(source.portal || source.loginType || "").trim().toLowerCase();
  const studentMode =
    portal === "student" ||
    source.studentMode === true ||
    source.isStudentLogin === true ||
    Boolean(source.grNumber ?? source.gr);
  return {
    email: pickEmail(source),
    password: pickPassword(source),
    schoolCode: pickSchoolCode(source) || undefined,
    studentMode,
    ...captcha,
    latitude: pickCoord(source, "latitude", "lat"),
    longitude: pickCoord(source, "longitude", "lon", "lng"),
    accuracyM: pickCoord(source, "accuracyM", "accuracy"),
  };
}

function fromUrlEncoded(text: string): LoginPayload {
  const params = new URLSearchParams(text);
  const record: Record<string, unknown> = {};
  params.forEach((v, k) => {
    record[k] = v;
  });
  return fromRecord(record);
}

function fromJsonText(text: string): LoginPayload {
  const body = JSON.parse(text) as Record<string, unknown>;
  if (Array.isArray(body)) {
    throw new AuthError("Invalid JSON body", 400);
  }
  return fromRecord(body);
}

export async function parseLoginPayload(request: NextRequest): Promise<LoginPayload> {
  const contentType = (request.headers.get("content-type") || "").toLowerCase();

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const record: Record<string, unknown> = {};
    form.forEach((value, key) => {
      record[key] = typeof value === "string" ? value : value.name;
    });
    return fromRecord(record);
  }

  const text = (await request.text()).trim();
  if (!text) {
    throw new AuthError("Email aur password required", 400);
  }

  if (
    contentType.includes("application/x-www-form-urlencoded") ||
    (!text.startsWith("{") && !text.startsWith("[") && text.includes("="))
  ) {
    return fromUrlEncoded(text);
  }

  try {
    return fromJsonText(text);
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError("Invalid request body", 400);
  }
}

/** @deprecated use parseLoginPayload */
export async function parseLoginCredentials(request: NextRequest) {
  const p = await parseLoginPayload(request);
  return { email: p.email, password: p.password };
}
