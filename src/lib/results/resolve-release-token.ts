import "server-only";

import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { extractBearerToken } from "@/lib/mobile-api";
import { parseSessionToken } from "@/lib/session-token";
import {
  parseReleaseUnlockToken,
  parseResultReleaseToken,
  STAFF_RESULT_UNLOCK_COOKIE,
  type ParsedResultReleaseToken,
  type ReleaseSemScope,
} from "@/lib/results/release-token";

function cleanTokenInput(raw: string): string {
  let s = String(raw || "").trim();
  const marker = "/staff-result/";
  const idx = s.indexOf(marker);
  if (idx >= 0) s = s.slice(idx + marker.length);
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

/**
 * Resolve a staff result release token either from signed HMAC payload
 * OR from the DB-backed Notification (`shortKey: "r_..."` or truncated legacy `href`).
 */
export async function resolveResultReleaseToken(
  rawToken: string,
): Promise<ParsedResultReleaseToken | null> {
  const direct = await parseResultReleaseToken(rawToken);
  if (direct) return direct;

  const clean = cleanTokenInput(rawToken);
  if (!clean || clean.length < 8) return null;

  const prefix = clean.slice(0, 64);

  type ReleaseMeta = {
    kind?: string;
    shortKey?: string;
    general?: boolean;
    personalToken?: string;
    examId?: string;
    classId?: string | null;
    termKey?: string | null;
    sem?: ReleaseSemScope | null;
    url?: string;
    path?: string;
    schoolId?: string;
  };
  type ReleaseRow = {
    userId: string;
    schoolId: string | null;
    href: string | null;
    metaJson: string | null;
    createdAt: Date;
  };

  const fromMeta = (row: ReleaseRow, meta: ReleaseMeta): ParsedResultReleaseToken | null => {
    const schoolId = row.schoolId || meta.schoolId || "";
    if (!meta.examId || !schoolId) return null;
    return {
      schoolId,
      examId: meta.examId,
      classId: meta.classId || undefined,
      termKey: meta.termKey || undefined,
      sem:
        meta.sem === "sem1" || meta.sem === "sem2" || meta.sem === "all"
          ? meta.sem
          : undefined,
      // Shared/general links are not tied to a single teacher account
      targetUserId: meta.general ? undefined : row.userId || undefined,
      issuedAt: Math.floor(row.createdAt.getTime() / 1000),
    };
  };

  const matchRow = async (row: ReleaseRow): Promise<ParsedResultReleaseToken | null> => {
    if (!row.metaJson) return null;
    let meta: ReleaseMeta;
    try {
      meta = JSON.parse(row.metaJson) as ReleaseMeta;
    } catch {
      return null;
    }
    if (meta.kind !== "result_release_link") return null;

    // Exact shortKey match (personal + general release links)
    if (meta.shortKey && meta.shortKey === clean) {
      const parsed = fromMeta(row, meta);
      if (parsed) return parsed;
    }

    // Recover full token stored inside metaJson (e.g. if Notification.href was truncated at 191 chars)
    for (const stored of [meta.personalToken, meta.path, meta.url]) {
      if (!stored) continue;
      const cleanedStored = cleanTokenInput(stored);
      if (
        cleanedStored === clean ||
        cleanedStored.startsWith(clean) ||
        clean.startsWith(cleanedStored.slice(0, 60))
      ) {
        const parsedStored = await parseResultReleaseToken(stored);
        if (parsedStored) return parsedStored;
      }
    }

    // Fallback directly from metaJson fields if row.href matched the truncated prefix
    if (
      meta.examId &&
      row.href &&
      (cleanTokenInput(row.href) === clean ||
        cleanTokenInput(row.href).startsWith(prefix))
    ) {
      const parsed = fromMeta(row, meta);
      if (parsed) return parsed;
    }
    return null;
  };

  const select = {
    userId: true,
    schoolId: true,
    href: true,
    metaJson: true,
    createdAt: true,
  } as const;

  // NOTE: Never use Prisma `contains` (LIKE) on Notification.href/metaJson here —
  // MariaDB throws "Illegal mix of collations ... for operation 'like'" (error 1267)
  // which made every app result link fail with "Invalid or expired link".
  // 1) Exact href match (fast path for `r_...` short keys)
  const exactRows = await prisma.notification.findMany({
    where: {
      type: "result",
      href: { in: [`/staff-result/${clean}`, clean, `staff-result/${clean}`] },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
    select,
  });
  for (const row of exactRows) {
    const parsed = await matchRow(row);
    if (parsed) return parsed;
  }

  // 2) Bounded recent scan matched in JS (legacy truncated links / meta-only keys)
  const recentRows = await prisma.notification.findMany({
    where: { type: "result" },
    orderBy: { createdAt: "desc" },
    take: 200,
    select,
  });
  for (const row of recentRows) {
    const hrefClean = row.href ? cleanTokenInput(row.href) : "";
    const metaHit =
      (row.metaJson?.includes(clean.slice(0, 32)) ?? false) ||
      (row.metaJson?.includes(prefix) ?? false);
    if (!metaHit && hrefClean !== clean && !hrefClean.startsWith(prefix)) continue;
    const parsed = await matchRow(row);
    if (parsed) return parsed;
  }

  return null;
}

/**
 * Resolve verified staff viewer from unlock cookie, X-Release-Unlock-Token header,
 * query param `unlockToken`, or already-authenticated app session JWT (Bearer / shs_session cookie).
 */
export async function resolveReleaseViewer(
  request: NextRequest,
  parsed: ParsedResultReleaseToken,
): Promise<{ id: string; name: string; role: string } | null> {
  const unlockCandidates = [
    request.headers.get("x-release-unlock-token")?.trim(),
    request.nextUrl.searchParams.get("unlockToken")?.trim(),
    request.cookies.get(STAFF_RESULT_UNLOCK_COOKIE)?.value,
    extractBearerToken(request.headers.get("authorization")),
  ].filter((v): v is string => Boolean(v));

  for (const candidate of unlockCandidates) {
    const claims = await parseReleaseUnlockToken(candidate);
    if (claims && claims.s === parsed.schoolId && claims.e === parsed.examId) {
      const user = await prisma.user.findFirst({
        where: {
          id: claims.u,
          schoolId: parsed.schoolId,
          isActive: true,
          role: { in: ["teacher", "supervisor", "school_admin", "clerk"] },
        },
        select: { id: true, name: true, role: true },
      });
      if (user) return user;
    }
  }

  // Also trust logged-in school staff session (Web cookie or Mobile App Bearer JWT)
  const sessionCandidates = [
    extractBearerToken(request.headers.get("authorization")),
    request.cookies.get("shs_session")?.value,
  ].filter((v): v is string => Boolean(v));

  for (const token of sessionCandidates) {
    const session = await parseSessionToken(token);
    if (
      session &&
      session.schoolId === parsed.schoolId &&
      ["teacher", "supervisor", "school_admin", "clerk"].includes(session.role)
    ) {
      const user = await prisma.user.findFirst({
        where: {
          id: session.userId,
          schoolId: parsed.schoolId,
          isActive: true,
          role: { in: ["teacher", "supervisor", "school_admin", "clerk"] },
        },
        select: { id: true, name: true, role: true },
      });
      if (user) return user;
    }
  }

  return null;
}
