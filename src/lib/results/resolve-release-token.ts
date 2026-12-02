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
  const rows = await prisma.notification.findMany({
    where: {
      type: "result",
      OR: [
        { href: { contains: prefix } },
        { metaJson: { contains: clean.slice(0, 32) } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 15,
    select: {
      id: true,
      userId: true,
      schoolId: true,
      href: true,
      metaJson: true,
      createdAt: true,
    },
  });

  for (const row of rows) {
    if (!row.metaJson) continue;
    try {
      const meta = JSON.parse(row.metaJson) as {
        kind?: string;
        shortKey?: string;
        personalToken?: string;
        examId?: string;
        classId?: string | null;
        termKey?: string | null;
        sem?: ReleaseSemScope | null;
        url?: string;
        path?: string;
        schoolId?: string;
      };
      if (meta.kind !== "result_release_link") continue;

      // Exact shortKey match
      if (meta.shortKey && meta.shortKey === clean && meta.examId) {
        const schoolId = row.schoolId || meta.schoolId || "";
        if (!schoolId) continue;
        return {
          schoolId,
          examId: meta.examId,
          classId: meta.classId || undefined,
          termKey: meta.termKey || undefined,
          sem:
            meta.sem === "sem1" || meta.sem === "sem2" || meta.sem === "all"
              ? meta.sem
              : undefined,
          targetUserId: row.userId || undefined,
          issuedAt: Math.floor(row.createdAt.getTime() / 1000),
        };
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
        const schoolId = row.schoolId || meta.schoolId || "";
        if (!schoolId) continue;
        return {
          schoolId,
          examId: meta.examId,
          classId: meta.classId || undefined,
          termKey: meta.termKey || undefined,
          sem:
            meta.sem === "sem1" || meta.sem === "sem2" || meta.sem === "all"
              ? meta.sem
              : undefined,
          targetUserId: row.userId || undefined,
          issuedAt: Math.floor(row.createdAt.getTime() / 1000),
        };
      }
    } catch {
      /* ignore malformed metaJson */
    }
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
