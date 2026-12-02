import { randomBytes } from "crypto";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireSchoolAuth } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { getTerm, isValidTermKey, parseExamTermMeta } from "@/lib/results/exam-terms";
import {
  createResultReleaseToken,
  staffResultPath,
  type ReleaseSemScope,
} from "@/lib/results/release-token";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

type ReleaseAudience = "app_teachers" | "all_teachers" | "all_staff";

const LIVE_PUBLIC_APP_URL = "https://school.codeatinfotech.com";

function normalizePublicOrigin(raw: string | undefined | null): string | null {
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

function resolveBaseUrl(request: NextRequest): string {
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

function normalizeReleaseUrl(url: string, baseOrigin: string): string {
  const trimmed = (url || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/")) return `${baseOrigin}${trimmed}`;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.hostname.toLowerCase() === "school.codeatinfotech.com" ||
      /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(parsed.hostname)
    ) {
      return `${baseOrigin}${parsed.pathname}${parsed.search}`;
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth([
      "school_admin",
      "teacher",
      "clerk",
      "supervisor",
    ]);

    const teachers = await prisma.user.findMany({
      where: {
        schoolId: session.schoolId,
        isActive: true,
        role: { in: ["teacher", "supervisor", "clerk", "school_admin"] },
      },
      select: {
        id: true,
        name: true,
        role: true,
        sessions: {
          where: { channel: "mobile" },
          orderBy: { lastSeenAt: "desc" },
          take: 1,
          select: { id: true, lastSeenAt: true },
        },
      },
    });

    const onlyTeachers = teachers.filter((u) => u.role === "teacher");
    const mobileAppTeachers = onlyTeachers.filter((u) => u.sessions.length > 0);

    const recentNotifs = await prisma.notification.findMany({
      where: {
        schoolId: session.schoolId,
        type: "result",
      },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        title: true,
        body: true,
        href: true,
        metaJson: true,
        createdAt: true,
      },
    });

    const baseOrigin = resolveBaseUrl(request);
    const seenKeys = new Set<string>();
    const recentReleases: Array<{
      id: string;
      title: string;
      url: string;
      createdAt: string;
    }> = [];
    for (const row of recentNotifs) {
      let url = row.href || "";
      let key = row.title;
      if (row.metaJson) {
        try {
          const meta = JSON.parse(row.metaJson) as {
            kind?: string;
            generalUrl?: string;
            url?: string;
            path?: string;
            shortKey?: string;
            examId?: string;
            termKey?: string;
          };
          if (meta.kind === "result_release_link") {
            url =
              meta.generalUrl ||
              meta.url ||
              meta.path ||
              (meta.shortKey ? staffResultPath(meta.shortKey) : "") ||
              url;
            key = `${meta.examId || ""}:${meta.termKey || ""}:${row.createdAt.toISOString().slice(0, 16)}`;
          }
        } catch {
          /* ignore */
        }
      }
      const normalizedUrl = normalizeReleaseUrl(url, baseOrigin);
      if (!normalizedUrl || seenKeys.has(key)) continue;
      seenKeys.add(key);
      recentReleases.push({
        id: row.id,
        title: row.title,
        url: normalizedUrl,
        createdAt: row.createdAt.toISOString(),
      });
      if (recentReleases.length >= 6) break;
    }

    return mobileJson(
      {
        mobileAppTeacherCount: mobileAppTeachers.length,
        totalActiveTeacherCount: onlyTeachers.length,
        totalStaffCount: teachers.length,
        recentReleases,
      },
      undefined,
      origin,
    );
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("[release-link GET]", e);
    return mobileJson({ error: "Failed to load release summary" }, { status: 500 }, origin);
  }
}

export async function POST(request: NextRequest) {
  const reqOrigin = request.headers.get("origin");
  try {
    const session = await requireSchoolAuth([
      "school_admin",
      "teacher",
      "clerk",
      "supervisor",
    ]);
    const body = await request.json().catch(() => ({}));
    const examId = String(body.examId || "").trim();
    const classId = String(body.classId || "").trim() || null;
    const termKey = String(body.termKey || "").trim() || null;
    const semRaw = String(body.sem || "").trim().toLowerCase();
    const sem: ReleaseSemScope | null =
      semRaw === "sem1" || semRaw === "sem2" || semRaw === "all" ? semRaw : null;
    const audience: ReleaseAudience =
      body.audience === "all_teachers" || body.audience === "all_staff"
        ? body.audience
        : "app_teachers";

    if (!examId) {
      return mobileJson({ error: "examId is required" }, { status: 400 }, reqOrigin);
    }

    const [exam, school, settings] = await Promise.all([
      prisma.exam.findFirst({
        where: { id: examId, schoolId: session.schoolId },
        select: {
          id: true,
          name: true,
          academicYear: true,
          standard: true,
          section: true,
          termMeta: true,
        },
      }),
      prisma.school.findUnique({
        where: { id: session.schoolId },
        select: { name: true, code: true },
      }),
      prisma.schoolSettings.findUnique({
        where: { schoolId: session.schoolId },
        select: { schoolName: true },
      }),
    ]);

    if (!exam) {
      return mobileJson({ error: "Exam not found" }, { status: 404 }, reqOrigin);
    }

    const meta = parseExamTermMeta(exam.termMeta);
    const term =
      termKey && isValidTermKey(termKey, meta) ? getTerm(meta, termKey) : null;

    const termLabelGu = term
      ? term.labelGu
      : sem === "sem1"
        ? "પ્રથમ પરીક્ષા"
        : sem === "sem2"
          ? "દ્વિતીય પરીક્ષા"
          : "વાર્ષિક પરિણામ";
    const termLabelEn = term
      ? term.labelEn
      : sem === "sem1"
        ? "First Exam"
        : sem === "sem2"
          ? "Second Exam"
          : "Annual Result";

    const rolesToQuery =
      audience === "all_staff"
        ? ["teacher", "supervisor", "clerk", "school_admin"]
        : ["teacher"];

    const candidates = await prisma.user.findMany({
      where: {
        schoolId: session.schoolId,
        isActive: true,
        role: { in: rolesToQuery },
      },
      select: {
        id: true,
        name: true,
        role: true,
        sessions: {
          where: { channel: "mobile" },
          take: 1,
          select: { id: true },
        },
      },
      orderBy: { name: "asc" },
    });

    const appOnlyUsers = candidates.filter((u) => u.sessions.length > 0);
    const recipients =
      audience === "app_teachers"
        ? appOnlyUsers.length > 0
          ? appOnlyUsers
          : candidates
        : candidates;

    const targetUsed =
      audience === "app_teachers" && appOnlyUsers.length > 0
        ? "mobile_app_teachers"
        : audience === "all_staff"
          ? "all_staff"
          : "all_active_teachers";

    const origin = resolveBaseUrl(request);
    const generalToken = await createResultReleaseToken({
      schoolId: session.schoolId,
      examId: exam.id,
      classId,
      termKey,
      sem,
    });
    const generalPath = staffResultPath(generalToken);
    const generalUrl = `${origin}${generalPath}`;

    const stdLabel = [
      exam.standard ? `ધો.${exam.standard} / Std ${exam.standard}` : "",
      exam.section ? `(${exam.section})` : "",
    ]
      .filter(Boolean)
      .join(" ");
    const schoolTitle = settings?.schoolName || school?.name || "School";

    const title = `📊 પરિણામ જાહેર • ${stdLabel || exam.name} — ${termLabelGu} (${termLabelEn})`;

    if (recipients.length > 0) {
      const notifRows = await Promise.all(
        recipients.map(async (u) => {
          const personalToken = await createResultReleaseToken({
            schoolId: session.schoolId,
            examId: exam.id,
            classId,
            termKey,
            sem,
            targetUserId: u.id,
          });
          // Keep href short (`r_<hex>`) so Notification.href VARCHAR(191) in MySQL NEVER truncates the token
          const shortKey = `r_${randomBytes(10).toString("hex")}`;
          const shortPath = staffResultPath(shortKey);
          const personalUrl = `${origin}${shortPath}`;
          const fullSignedPath = staffResultPath(personalToken);
          return {
            userId: u.id,
            schoolId: session.schoolId,
            type: "result",
            title,
            body: `${schoolTitle} (${exam.academicYear}) • લિંક ખોલીને તમારા એપ પાસવર્ડથી સંપૂર્ણ પરિણામ જુઓ: ${personalUrl}`,
            href: shortPath,
            metaJson: JSON.stringify({
              kind: "result_release_link",
              shortKey,
              personalToken,
              schoolId: session.schoolId,
              examId: exam.id,
              classId,
              termKey,
              sem,
              url: personalUrl,
              path: shortPath,
              fullPath: fullSignedPath,
              generalUrl,
              releasedBy: session.name,
            }),
          };
        }),
      );

      await prisma.notification.createMany({ data: notifRows });
    }

    return mobileJson(
      {
        success: true,
        notifiedCount: recipients.length,
        mobileAppTeacherCount: appOnlyUsers.length,
        targetUsed,
        generalPath,
        generalUrl,
        recipients: recipients.map((r) => ({ id: r.id, name: r.name, role: r.role })),
      },
      undefined,
      reqOrigin,
    );
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, reqOrigin);
    }
    console.error("[release-link POST]", e);
    return mobileJson({ error: "Failed to release result link" }, { status: 500 }, reqOrigin);
  }
}
