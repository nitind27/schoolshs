import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireStudentAuth } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import { resolvePublicBaseUrl } from "@/lib/public-url";
import { parseExamTermMeta, getTerm, isValidTermKey } from "@/lib/results/exam-terms";
import {
  buildUpperPrimary404SubjectRowsFromResults,
  isUpperPrimary404Standard,
  upperPrimary404SessionForTerm,
  upperPrimary404SessionLabels,
} from "@/lib/results/pragati-patrak";
import {
  createStudentResultToken,
  studentResultPath,
  type StudentResultSemScope,
} from "@/lib/results/student-result-token";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

function normalizeSem(raw: unknown): StudentResultSemScope | undefined {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "sem1" || s === "sem2" || s === "all") return s;
  return undefined;
}

async function handleResultLink(
  request: NextRequest,
  input: { examId?: string | null; termKey?: string | null; sem?: string | null },
) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireStudentAuth();
    const baseUrl = resolvePublicBaseUrl(request);

    const student = await prisma.student.findFirst({
      where: {
        id: session.studentId,
        schoolId: session.schoolId,
        status: { not: "archived" },
      },
      include: {
        school: { select: { id: true, code: true, udiseCode: true } },
        reportCards: {
          where: { isPublished: true },
          orderBy: { createdAt: "desc" },
        },
        examResults: {
          include: { exam: true, subject: true },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!student) {
      return mobileJson({ error: "Student not found" }, { status: 404 }, origin);
    }

    const schoolCode = (student.school?.code || student.school?.udiseCode || "").trim();
    const requestedExamId = String(input.examId || "").trim() || null;
    const requestedTermKey = String(input.termKey || "").trim() || null;
    const requestedSem = normalizeSem(input.sem);

    // Group student's exam results by examId
    const resultsByExam = new Map<string, typeof student.examResults>();
    for (const row of student.examResults) {
      const list = resultsByExam.get(row.examId) || [];
      list.push(row);
      resultsByExam.set(row.examId, list);
    }

    const publishedRcByExam = new Map<string, (typeof student.reportCards)[number]>();
    for (const rc of student.reportCards) {
      if (rc.examId && !publishedRcByExam.has(rc.examId)) {
        publishedRcByExam.set(rc.examId, rc);
      }
    }

    // Collect candidate examIds (published exam, published term, or published reportCard)
    const candidateExamIds = Array.from(
      new Set<string>([
        ...Array.from(publishedRcByExam.keys()),
        ...Array.from(resultsByExam.keys()),
      ]),
    );

    const candidateExams = candidateExamIds.length
      ? await prisma.exam.findMany({
          where: { id: { in: candidateExamIds }, schoolId: session.schoolId },
          orderBy: { createdAt: "desc" },
        })
      : [];

    type LinkEntry = {
      examId: string;
      examName: string;
      academicYear: string;
      termKey?: string;
      termLabelEn?: string;
      termLabelGu?: string;
      sem?: StudentResultSemScope;
      token: string;
      path: string;
      url: string;
    };

    const links: LinkEntry[] = [];

    for (const exam of candidateExams) {
      const rc = publishedRcByExam.get(exam.id);
      const rows = resultsByExam.get(exam.id) || [];
      const meta = parseExamTermMeta(exam.termMeta);
      const publishedTerms = meta.terms.filter((t) => t.published);
      const isAnyPublished =
        Boolean(exam.isPublished) || Boolean(rc) || publishedTerms.length > 0;
      if (!isAnyPublished) continue;

      const std = exam.standard || student.standard;
      const isUpper404 = isUpperPrimary404Standard(schoolCode, std);
      const cardRows = isUpper404
        ? buildUpperPrimary404SubjectRowsFromResults(rows, {
            schoolCode,
            standard: std,
            termMeta: exam.termMeta,
          })
        : null;

      let defaultSem: StudentResultSemScope | undefined;
      let defaultTermKey: string | undefined;
      if (cardRows?.length) {
        const sem1Count = cardRows.filter(
          (r) => r.sem1Max != null && (r.sem1Obtained != null || r.sem1Absent),
        ).length;
        const sem2Count = cardRows.filter(
          (r) => r.sem2Max != null && (r.sem2Obtained != null || r.sem2Absent),
        ).length;
        defaultSem =
          sem1Count === 0 && sem2Count > 0
            ? "sem2"
            : sem1Count > 0 && sem2Count >= 5
              ? "all"
              : "sem1";
        defaultTermKey =
          defaultSem === "sem1" ? "mid1" : defaultSem === "sem2" ? "mid2" : undefined;
      } else if (publishedTerms.length === 1 && !exam.isPublished && !rc) {
        defaultTermKey = publishedTerms[0]!.key;
      }

      const effectiveTermKey =
        requestedExamId === exam.id && requestedTermKey
          ? requestedTermKey
          : defaultTermKey;
      const effectiveSem =
        requestedExamId === exam.id && requestedSem
          ? requestedSem
          : defaultSem;

      // Ensure non-exam-published requests only open a published term when termKey is used
      if (
        !exam.isPublished &&
        !rc &&
        effectiveTermKey &&
        isValidTermKey(effectiveTermKey, meta)
      ) {
        const tObj = getTerm(meta, effectiveTermKey);
        if (!tObj?.published) continue;
      }

      const token = await createStudentResultToken({
        schoolId: session.schoolId,
        studentId: student.id,
        examId: exam.id,
        termKey: effectiveTermKey,
        sem: effectiveSem,
      });
      const path = studentResultPath(token);
      const labels404 =
        isUpper404 && effectiveSem
          ? upperPrimary404SessionLabels(
              effectiveSem === "all" ? "annual" : effectiveSem,
              std,
              exam.academicYear,
              exam.name,
            )
          : null;
      const matchedTerm = effectiveTermKey ? getTerm(meta, effectiveTermKey) : null;

      links.push({
        examId: exam.id,
        examName: labels404?.examName || exam.name,
        academicYear: exam.academicYear,
        ...(effectiveTermKey ? { termKey: effectiveTermKey } : {}),
        ...(labels404?.termLabelEn || matchedTerm?.labelEn
          ? { termLabelEn: labels404?.termLabelEn || matchedTerm?.labelEn }
          : {}),
        ...(labels404?.termLabelGu || matchedTerm?.labelGu
          ? { termLabelGu: labels404?.termLabelGu || matchedTerm?.labelGu }
          : {}),
        ...(effectiveSem ? { sem: effectiveSem } : {}),
        token,
        path,
        url: `${baseUrl}${path}`,
      });
    }

    // If caller asked for a specific termKey/sem on the selected exam, build exact token
    let selected = requestedExamId
      ? links.find((l) => l.examId === requestedExamId) || null
      : links[0] || null;

    if (selected && (requestedTermKey || requestedSem)) {
      const targetExam = candidateExams.find((e) => e.id === selected!.examId);
      const targetMeta = targetExam ? parseExamTermMeta(targetExam.termMeta) : null;
      const targetTerm =
        requestedTermKey && targetMeta && isValidTermKey(requestedTermKey, targetMeta)
          ? getTerm(targetMeta, requestedTermKey)
          : null;
      const std = targetExam?.standard || student.standard;
      const semFromTerm =
        !requestedSem && targetTerm && isUpperPrimary404Standard(schoolCode, std)
          ? targetTerm.role === "final"
            ? ("all" as const)
            : upperPrimary404SessionForTerm(targetTerm)
          : undefined;
      const finalSem = requestedSem || semFromTerm || selected.sem;
      const finalTermKey = requestedTermKey || selected.termKey;
      const token = await createStudentResultToken({
        schoolId: session.schoolId,
        studentId: student.id,
        examId: selected.examId,
        termKey: finalTermKey,
        sem: finalSem,
      });
      const path = studentResultPath(token);
      selected = {
        ...selected,
        ...(finalTermKey ? { termKey: finalTermKey } : {}),
        ...(finalSem ? { sem: finalSem } : {}),
        token,
        path,
        url: `${baseUrl}${path}`,
      };
    }

    if (!selected) {
      return mobileJson(
        {
          success: false,
          error: "No published result available yet",
          errorGu: "હજુ સુધી કોઈ પ્રકાશિત પરિણામ ઉપલબ્ધ નથી",
          url: null,
          resultUrl: null,
          links: [],
        },
        { status: 404 },
        origin,
      );
    }

    return mobileJson(
      {
        success: true,
        url: selected.url,
        resultUrl: selected.url,
        path: selected.path,
        token: selected.token,
        examId: selected.examId,
        examName: selected.examName,
        academicYear: selected.academicYear,
        termKey: selected.termKey ?? null,
        sem: selected.sem ?? null,
        links,
      },
      undefined,
      origin,
    );
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("GET/POST /api/student-portal/result-link:", e);
    return mobileJson({ error: "Failed to create result link" }, { status: 500 }, origin);
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  return handleResultLink(request, {
    examId: searchParams.get("examId"),
    termKey: searchParams.get("termKey") || searchParams.get("term"),
    sem: searchParams.get("sem"),
  });
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    examId?: string | null;
    termKey?: string | null;
    term?: string | null;
    sem?: string | null;
  };
  return handleResultLink(request, {
    examId: body.examId,
    termKey: body.termKey || body.term,
    sem: body.sem,
  });
}
