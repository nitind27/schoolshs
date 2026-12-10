import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requireStudentAuth, AuthError } from "@/lib/auth";
import { mobileJson, mobileOptions } from "@/lib/mobile-api";
import {
  combineStoredTermMarks,
  parseExamTermMeta,
  readTermAbsent,
  readTermInternalScore,
  displayMarksFromRemarks,
  readTermScore,
  resolveTermInternalMax,
  termEntryMax,
  termShowsInternalSplit,
} from "@/lib/results/exam-terms";
import { parseTermRemarks } from "@/lib/results/marks-sheet-config";
import { summarizeTermMarks } from "@/lib/results/exam-rules";
import {
  buildUpperPrimary404SubjectRowsFromResults,
  examSubjectDisplayRank,
  isUpperPrimary404Standard,
  pragatiSessionTotals,
  upperPrimary404SessionForTerm,
  upperPrimary404SessionLabels,
  type PragatiSubjectRow,
} from "@/lib/results/pragati-patrak";
import { assignRanks } from "@/lib/results/calculations";
import { loadSchoolExamRules } from "@/lib/results/exam-stats";
import { formatBoardSeatNumber } from "@/lib/exam-seat-series";
import { createResultVerifyToken } from "@/lib/results/verify-token";
import {
  createStudentResultToken,
  studentResultPath,
} from "@/lib/results/student-result-token";
import { resolvePublicBaseUrl } from "@/lib/public-url";
import { syncGrEntryForStudent } from "@/lib/gr-student-sync";
import { logStudentEdits, studentAuditLabel } from "@/lib/change-log";

export const dynamic = "force-dynamic";

function cardSubjectForApp(
  row: PragatiSubjectRow,
  session: "sem1" | "sem2" | "annual",
) {
  const got =
    session === "sem1"
      ? row.sem1Obtained
      : session === "sem2"
        ? row.sem2Obtained
        : row.annualObtained;
  const max =
    session === "sem1"
      ? row.sem1Max
      : session === "sem2"
        ? row.sem2Max
        : row.annualMax;
  const isAbsent =
    session === "sem1"
      ? row.sem1Absent
      : session === "sem2"
        ? row.sem2Absent
        : row.sem1Absent || row.sem2Absent;
  const grade =
    session === "sem1"
      ? row.sem1Grade
      : session === "sem2"
        ? row.sem2Grade
        : row.annualGrade;
  return {
    code: row.key,
    name: row.name,
    maxMarks: max ?? 0,
    marks: got,
    marksObtained: got,
    first: row.sem1Obtained,
    second: row.sem2Obtained,
    annual: row.annualObtained,
    grade: grade || null,
    isAbsent,
  };
}

function upperPrimarySummaryFromTotals(
  totals: ReturnType<typeof pragatiSessionTotals>,
) {
  const pending = totals.percentage == null;
  const passed = totals.result === "પાસ";
  return {
    obtained: totals.obtained,
    max: totals.max,
    percent: totals.percentage ?? 0,
    grade: pending ? "—" : totals.grade || "—",
    result: pending ? ("pending" as const) : passed ? ("pass" as const) : ("fail" as const),
    resultGu: pending ? "" : passed ? "પાસ થાય છે" : "નાપાસ થાય છે",
  };
}

function activeReportSessionForUpper404(
  cardRows: PragatiSubjectRow[] | null,
): "sem1" | "sem2" | "annual" {
  if (!cardRows?.length) return "sem1";
  const sem1Count = cardRows.filter(
    (r) => r.sem1Max != null && (r.sem1Obtained != null || r.sem1Absent),
  ).length;
  const sem2Count = cardRows.filter(
    (r) => r.sem2Max != null && (r.sem2Obtained != null || r.sem2Absent),
  ).length;
  if (sem1Count === 0 && sem2Count > 0) return "sem2";
  // Only switch report card to full annual (/1800) once sem2 is substantially populated.
  if (sem1Count > 0 && sem2Count >= 5) return "annual";
  return "sem1";
}

async function computeUpper404RanksForStudent(opts: {
  schoolId: string;
  schoolCode: string | null | undefined;
  student: {
    id: string;
    classId: string | null;
    standard: string | null;
    section: string | null;
  };
  exams: Array<{ id: string; standard: string | null; termMeta: string | null }>;
}): Promise<Map<string, number>> {
  const rankMap = new Map<string, number>();
  const upperExams = opts.exams.filter((e) =>
    isUpperPrimary404Standard(opts.schoolCode, e.standard || opts.student.standard),
  );
  if (!upperExams.length) return rankMap;

  const classmates = await prisma.student.findMany({
    where: {
      schoolId: opts.schoolId,
      status: { not: "archived" },
      ...(opts.student.classId
        ? { classId: opts.student.classId }
        : {
            standard: opts.student.standard || undefined,
            section: opts.student.section || undefined,
          }),
    },
    select: { id: true },
  });
  const classmateIds = classmates.map((c) => c.id);
  if (!classmateIds.length) return rankMap;

  const classResults = await prisma.examResult.findMany({
    where: {
      examId: { in: upperExams.map((e) => e.id) },
      studentId: { in: classmateIds },
    },
    include: { subject: { select: { code: true, name: true, maxMarks: true } } },
  });

  const byExamStudent = new Map<string, typeof classResults>();
  for (const r of classResults) {
    const key = `${r.examId}::${r.studentId}`;
    const list = byExamStudent.get(key) || [];
    list.push(r);
    byExamStudent.set(key, list);
  }

  for (const exam of upperExams) {
    const std = exam.standard || opts.student.standard;
    for (const session of ["sem1", "sem2", "annual"] as const) {
      const rankable: Array<{ studentId: string; percentage: number; totalFinal: number }> = [];
      for (const sid of classmateIds) {
        const rows = byExamStudent.get(`${exam.id}::${sid}`);
        if (!rows?.length) continue;
        const pRows = buildUpperPrimary404SubjectRowsFromResults(rows, {
          schoolCode: opts.schoolCode,
          standard: std,
          termMeta: exam.termMeta,
        });
        if (!pRows?.length) continue;
        const tot = pragatiSessionTotals(pRows, session, opts.schoolCode, std);
        if (tot.percentage == null || tot.result !== "પાસ") continue;
        rankable.push({
          studentId: sid,
          percentage: tot.percentage,
          totalFinal: tot.obtained,
        });
      }
      for (const r of assignRanks(rankable)) {
        if (r.studentId === opts.student.id) {
          rankMap.set(`${exam.id}::${session}`, r.rank);
        }
      }
    }
  }
  return rankMap;
}

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  const baseUrl = resolvePublicBaseUrl(request);
  try {
    const session = await requireStudentAuth();
    const rules = await loadSchoolExamRules(session.schoolId);

    const student = await prisma.student.findFirst({
      where: { id: session.studentId, schoolId: session.schoolId },
      include: {
        school: {
          select: {
            id: true,
            name: true,
            code: true,
            district: true,
            taluka: true,
            city: true,
            phone: true,
            email: true,
            udiseCode: true,
          },
        },
        schoolClass: true,
        reportCards: {
          where: { isPublished: true },
          orderBy: { createdAt: "desc" },
        },
        examResults: {
          where: { exam: { isPublished: true } },
          include: { exam: true, subject: true },
          orderBy: { createdAt: "desc" },
        },
        examSeatAssignments: {
          where: { isPublished: true },
          include: {
            exam: {
              select: {
                id: true,
                name: true,
                academicYear: true,
                standard: true,
                section: true,
                termMeta: true,
              },
            },
            schoolClass: {
              select: { name: true, standard: true, section: true },
            },
          },
          orderBy: { updatedAt: "desc" },
        },
      },
    });

    if (!student) {
      return mobileJson({ error: "Student not found" }, { status: 404 }, origin);
    }

    const schoolCodeFor404 = student.school?.code || student.school?.udiseCode;
    const examSeatAssignments = student.examSeatAssignments.map((assignment) => {
      const term = parseExamTermMeta(assignment.exam.termMeta).terms.find(
        (item) => item.key === assignment.termKey,
      );
      const isUpperSeat404 = isUpperPrimary404Standard(
        schoolCodeFor404,
        assignment.schoolClass.standard || assignment.exam.standard,
      );
      const labels404 =
        isUpperSeat404 && term
          ? upperPrimary404SessionLabels(
              upperPrimary404SessionForTerm(term),
              assignment.schoolClass.standard || assignment.exam.standard,
              assignment.exam.academicYear,
              assignment.exam.name,
            )
          : null;
      return {
        id: assignment.id,
        seatNumber: assignment.seatNumber,
        termKey: assignment.termKey,
        termLabelEn: labels404?.termLabelEn || term?.labelEn || assignment.termKey,
        termLabelGu: labels404?.termLabelGu || term?.labelGu || term?.labelEn || assignment.termKey,
        examDate: term?.examDate || null,
        examId: assignment.exam.id,
        academicYear: assignment.exam.academicYear,
        className: assignment.schoolClass.name,
        standard: assignment.schoolClass.standard,
        section: assignment.schoolClass.section,
      };
    });

    const seatByExamTerm = new Map(
      examSeatAssignments.map((item) => [`${item.examId}::${item.termKey}`, item.seatNumber]),
    );

    const resultsByExam = new Map<string, typeof student.examResults>();
    for (const row of student.examResults) {
      const list = resultsByExam.get(row.examId) || [];
      list.push(row);
      resultsByExam.set(row.examId, list);
    }
    for (const list of resultsByExam.values()) {
      list.sort(
        (a, b) => examSubjectDisplayRank(a.subject) - examSubjectDisplayRank(b.subject),
      );
    }

    const examListForRank = Array.from(resultsByExam.values())
      .map((list) => list[0]?.exam)
      .filter((e): e is NonNullable<typeof e> => Boolean(e));
    const upper404RankMap = student.schoolId
      ? await computeUpper404RanksForStudent({
          schoolId: student.schoolId,
          schoolCode: schoolCodeFor404,
          student: {
            id: student.id,
            classId: student.classId,
            standard: student.standard,
            section: student.section,
          },
          exams: examListForRank.map((e) => ({
            id: e.id,
            standard: e.standard,
            termMeta: e.termMeta,
          })),
        })
      : new Map<string, number>();

    const cardRowsByExamId = new Map<string, PragatiSubjectRow[]>();
    const activeSessionByExamId = new Map<string, "sem1" | "sem2" | "annual">();

    const examSummary = [];
    for (const [examId, rows] of resultsByExam) {
      const exam = rows[0]?.exam;
      if (!exam) continue;
      const meta = parseExamTermMeta(exam.termMeta);
      const termOrder = ["mid1", "mid2", "mid3", "mid4", "final"];
      const terms = [...meta.terms].sort((a, b) => {
        const ai = termOrder.indexOf(a.key);
        const bi = termOrder.indexOf(b.key);
        return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
      });
      const examStandard = exam.standard || student.standard;
      const cardRows = buildUpperPrimary404SubjectRowsFromResults(rows, {
        schoolCode: schoolCodeFor404,
        standard: examStandard,
        termMeta: exam.termMeta,
      });
      if (cardRows) {
        cardRowsByExamId.set(examId, cardRows);
        activeSessionByExamId.set(examId, activeReportSessionForUpper404(cardRows));
      }
      const sem1PopulatedCount = cardRows
        ? cardRows.filter(
            (r) => r.sem1Max != null && (r.sem1Obtained != null || r.sem1Absent),
          ).length
        : 0;
      const seenUpperSessions = new Set<"sem1" | "sem2">();
      for (const term of terms) {
        if (!term.published && !exam.isPublished) continue;
        const showSplit = termShowsInternalSplit(term);
        const paperMax = termEntryMax(term);
        const internalMax = resolveTermInternalMax(term);
        const sessionKey = upperPrimary404SessionForTerm(term);
        // For 404 Std 6-8, `final` is વર્ષાન્તે (annual); never duplicate `sem2` if `mid2` exists.
        if (cardRows && term.role === "final" && seenUpperSessions.has(sessionKey)) {
          continue;
        }
        const subjectMarks = rows.map((row) => {
          const termData = parseTermRemarks(row.remarks);
          const paper = readTermScore(term, termData, row.marksObtained);
          const internal = readTermInternalScore(term, termData);
          return {
            subjectType: "numeric" as const,
            code: row.subject?.code,
            name: row.subject?.name || "",
            maxMarks: row.subject?.maxMarks ?? paperMax,
            marks: showSplit ? paper : combineStoredTermMarks(paper, internal),
            isAbsent: readTermAbsent(term, termData) || row.isAbsent,
            termValue: showSplit
              ? paper
              : combineStoredTermMarks(paper, internal),
            internalValue: showSplit ? internal : null,
            paperMax,
            internalMax,
          };
        });
        const summary = cardRows
          ? upperPrimarySummaryFromTotals(
              pragatiSessionTotals(cardRows, sessionKey, schoolCodeFor404, examStandard),
            )
          : summarizeTermMarks(subjectMarks, rules, term.passMarks);
        const appSubjects = (
          cardRows
            ? cardRows.map((row) => cardSubjectForApp(row, sessionKey))
            : subjectMarks.map((subject) => ({
                code: subject.code,
                name: subject.name,
                maxMarks: subject.maxMarks,
                marks: subject.marks,
                marksObtained: subject.marks,
                first: null as number | null,
                second: null as number | null,
                annual: null as number | null,
                grade: null as string | null,
                isAbsent: subject.isAbsent,
              }))
        ).filter((subject) => subject.marks != null || subject.isAbsent);
        // Empty second semester was listed first and the app showed every subject as 0.
        if (!appSubjects.length) continue;
        // Skip incomplete partial sem2 entry (e.g. 1 draft subject) when sem1 is the active term.
        if (cardRows && sessionKey === "sem2" && sem1PopulatedCount > 0 && appSubjects.length < 5) {
          continue;
        }
        if (cardRows) seenUpperSessions.add(sessionKey);
        const labels404 = cardRows
          ? upperPrimary404SessionLabels(
              sessionKey,
              examStandard,
              exam.academicYear,
              exam.name,
            )
          : null;
        const verifyToken = student.schoolId
          ? await createResultVerifyToken({
              schoolId: student.schoolId,
              examId,
              studentId: student.id,
              termKey: term.key,
            })
          : undefined;
        const resultToken = student.schoolId
          ? await createStudentResultToken({
              schoolId: student.schoolId,
              studentId: student.id,
              examId,
              termKey: term.key,
              sem: cardRows ? sessionKey : undefined,
            })
          : undefined;
        const resultPath = resultToken ? studentResultPath(resultToken) : undefined;
        const resultUrl = resultPath ? `${baseUrl}${resultPath}` : undefined;
        const termRank =
          cardRows && summary.result === "pass"
            ? (upper404RankMap.get(`${examId}::${sessionKey}`) ?? null)
            : null;
        examSummary.push({
          examId,
          verifyToken,
          resultToken,
          resultPath,
          resultUrl,
          examName: labels404?.examName || exam.name,
          examType: labels404?.examType || exam.examType,
          academicYear: exam.academicYear,
          termKey: term.key,
          termLabelEn: labels404?.termLabelEn || term.labelEn,
          termLabelGu: labels404?.termLabelGu || term.labelGu,
          examDate: term.examDate,
          seatNumber: seatByExamTerm.get(`${examId}::${term.key}`) || "",
          obtained: summary.obtained,
          max: summary.max,
          percent: summary.percent,
          percentage: summary.percent,
          grade: summary.grade,
          rank: termRank,
          result: summary.result,
          resultStatus: summary.result,
          pass: summary.result === "pass",
          fail: summary.result === "fail",
          subjects: appSubjects,
        });
      }
    }

    const boardSeatNumber = formatBoardSeatNumber(
      student.schoolClass?.standard || student.standard,
      student,
    );

    const reportCardsWithVerify = await Promise.all(
      (student.reportCards || []).map(async (rc) => {
        const schoolCode = student.school?.code || student.school?.udiseCode;
        const examRows = rc.examId ? resultsByExam.get(rc.examId) || [] : [];
        const examObj = examRows[0]?.exam;
        const rcStandard = rc.standard || examObj?.standard || student.standard;
        const cardRows =
          (rc.examId ? cardRowsByExamId.get(rc.examId) : undefined) ??
          buildUpperPrimary404SubjectRowsFromResults(examRows, {
            schoolCode,
            standard: rcStandard,
            termMeta: examObj?.termMeta,
          });
        const activeSession =
          (rc.examId ? activeSessionByExamId.get(rc.examId) : undefined) ??
          activeReportSessionForUpper404(cardRows);
        const labels404 = cardRows
          ? upperPrimary404SessionLabels(
              activeSession,
              rcStandard,
              rc.academicYear,
              examObj?.name,
            )
          : null;
        const fresh = cardRows
          ? upperPrimarySummaryFromTotals(
              pragatiSessionTotals(cardRows, activeSession, schoolCode, rcStandard),
            )
          : null;
        const decided = fresh && fresh.result !== "pending" ? fresh : null;
        const stored = String(rc.result || "");
        const storedFlag = stored.includes("નાપાસ") || /\bfail\b/i.test(stored)
          ? "fail"
          : stored.includes("પાસ") || /\bpass\b/i.test(stored)
            ? "pass"
            : "pending";
        const flag = decided?.result || storedFlag;
        const resultGu =
          decided?.resultGu ||
          (flag === "pass" ? "પાસ થાય છે" : flag === "fail" ? "નાપાસ થાય છે" : stored);
        const computedRank =
          rc.examId && cardRows
            ? (upper404RankMap.get(`${rc.examId}::${activeSession}`) ?? null)
            : null;
        return {
          ...rc,
          examName: labels404?.examName ?? examObj?.name,
          examType: labels404?.examType ?? examObj?.examType,
          termKey: labels404?.termKey,
          termLabelEn: labels404?.termLabelEn,
          termLabelGu: labels404?.termLabelGu,
          totalMarks: decided ? decided.obtained : rc.totalMarks,
          maxMarks: decided ? decided.max : null,
          obtained: decided ? decided.obtained : rc.totalMarks,
          percentage: decided ? decided.percent : rc.percentage,
          grade: decided ? decided.grade : rc.grade,
          // App report card checks result === "pass". Gujarati stays on resultGu.
          result: flag,
          resultStatus: flag,
          resultGu,
          resultText: flag === "pass" ? "પાસ (PASS)" : flag === "fail" ? "નાપાસ (FAIL)" : resultGu,
          pass: flag === "pass",
          fail: flag === "fail",
          subjects: cardRows
            ? cardRows
                .map((row) => cardSubjectForApp(row, activeSession))
                .filter((subject) => subject.marks != null || subject.isAbsent)
            : undefined,
          rank: flag === "pass" ? (computedRank ?? rc.rank) : null,
          verifyToken:
            rc.examId && student.schoolId
              ? await createResultVerifyToken({
                  schoolId: student.schoolId,
                  examId: rc.examId,
                  studentId: student.id,
                  termKey:
                    labels404 && activeSession !== "annual" ? labels404.termKey : undefined,
                })
              : undefined,
          ...(await (async () => {
            if (!rc.examId || !student.schoolId) return {};
            const rt = await createStudentResultToken({
              schoolId: student.schoolId,
              studentId: student.id,
              examId: rc.examId,
              termKey:
                labels404 && activeSession !== "annual" ? labels404.termKey : undefined,
              sem: cardRows
                ? activeSession === "annual"
                  ? "all"
                  : activeSession
                : undefined,
            });
            const rp = studentResultPath(rt);
            return {
              resultToken: rt,
              resultPath: rp,
              resultUrl: `${baseUrl}${rp}`,
            };
          })()),
        };
      }),
    );

    const sortedExamResults = [...student.examResults].sort((a, b) => {
      if (a.examId !== b.examId) {
        return (b.exam?.createdAt?.getTime() ?? 0) - (a.exam?.createdAt?.getTime() ?? 0);
      }
      return examSubjectDisplayRank(a.subject) - examSubjectDisplayRank(b.subject);
    });
    const examResultsForApp = sortedExamResults.map((row) => {
      const shown = displayMarksFromRemarks(row.remarks, row.marksObtained);
      const isUpper404Row = isUpperPrimary404Standard(
        schoolCodeFor404,
        row.exam?.standard || student.standard,
      );
      const activeSession = isUpper404Row
        ? activeSessionByExamId.get(row.examId) ?? "sem1"
        : null;
      const labels404 =
        isUpper404Row && activeSession && activeSession !== "annual"
          ? upperPrimary404SessionLabels(
              activeSession,
              row.exam?.standard || student.standard,
              row.exam?.academicYear,
              row.exam?.name,
            )
          : null;
      return {
        ...row,
        ...(labels404
          ? {
              examName: labels404.examName,
              termKey: labels404.termKey,
              termLabelEn: labels404.termLabelEn,
              termLabelGu: labels404.termLabelGu,
              exam: row.exam
                ? {
                    ...row.exam,
                    name: labels404.examName,
                    examType: labels404.examType,
                    term: labels404.termLabelGu,
                  }
                : row.exam,
            }
          : {}),
        marksObtained: shown.marksObtained,
        obtained: shown.marksObtained,
        first: shown.first,
        second: shown.second,
      };
    });

    const latestResultUrl =
      reportCardsWithVerify[0]?.resultUrl ||
      examSummary[0]?.resultUrl ||
      null;

    return mobileJson(
      {
        student: {
          ...student,
          examResults: examResultsForApp,
          reportCards: reportCardsWithVerify,
          examSeatAssignments,
          examSummary,
          resultUrl: latestResultUrl,
          seatNumber: examSeatAssignments[0]?.seatNumber || "",
          examSeatNumber: examSeatAssignments[0]?.seatNumber || "",
          boardSeatNumber,
        },
        resultUrl: latestResultUrl,
        examSummary,
        rules,
      },
      undefined,
      origin,
    );
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    return mobileJson({ error: "Failed" }, { status: 500 }, origin);
  }
}

const STUDENT_SELF_EDITABLE_FIELDS = [
  "mobileNumber",
  "email",
  "bloodGroup",
  "birthPlace",
  "apaarId",
  "currentAddress",
  "currentCity",
  "currentDistrict",
  "currentPincode",
  "permanentAddress",
  "permanentCity",
  "permanentDistrict",
  "permanentPincode",
  "bankName",
  "branchName",
  "accountNumber",
  "ifscCode",
  "accountHolderName",
] as const;

export async function PATCH(request: NextRequest) {
  const origin = request.headers.get("origin");
  try {
    const session = await requireStudentAuth();
    const existing = await prisma.student.findFirst({
      where: { id: session.studentId, schoolId: session.schoolId },
    });
    if (!existing) {
      return mobileJson({ error: "Student not found" }, { status: 404 }, origin);
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const patch: Record<string, string | null> = {};
    for (const key of STUDENT_SELF_EDITABLE_FIELDS) {
      if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
      const raw = body[key];
      const str = raw == null ? "" : String(raw).trim();
      if (key === "mobileNumber" && str) {
        const digits = str.replace(/\D/g, "");
        if (digits.length !== 10) {
          return mobileJson(
            { error: "Mobile number must be 10 digits" },
            { status: 400 },
            origin,
          );
        }
        patch[key] = digits;
        continue;
      }
      if (key === "email" && str) {
        patch[key] = str.toLowerCase();
        continue;
      }
      if (key === "ifscCode" && str) {
        patch[key] = str.toUpperCase();
        continue;
      }
      if (
        key === "mobileNumber" ||
        key === "currentAddress" ||
        key === "currentCity" ||
        key === "currentDistrict" ||
        key === "currentPincode" ||
        key === "permanentAddress" ||
        key === "permanentCity" ||
        key === "permanentDistrict" ||
        key === "permanentPincode" ||
        key === "bankName" ||
        key === "branchName" ||
        key === "accountNumber" ||
        key === "ifscCode" ||
        key === "accountHolderName"
      ) {
        patch[key] = str;
      } else {
        patch[key] = str || null;
      }
    }

    if (!Object.keys(patch).length) {
      return mobileJson({ error: "No editable fields provided" }, { status: 400 }, origin);
    }

    const updated = await prisma.student.update({
      where: { id: existing.id },
      data: patch,
    });

    if (session.schoolId && updated.grNumber?.trim() && updated.status !== "draft") {
      await syncGrEntryForStudent(session.schoolId, updated);
    }

    await logStudentEdits(
      {
        userId: session.userId,
        name: studentAuditLabel(updated),
        role: "student",
        schoolId: session.schoolId,
      },
      updated.id,
      studentAuditLabel(updated),
      existing,
      updated,
    );

    return mobileJson({ success: true, student: updated }, undefined, origin);
  } catch (e) {
    if (e instanceof AuthError) {
      return mobileJson({ error: e.message }, { status: e.status }, origin);
    }
    console.error("PATCH /api/student-portal:", e);
    return mobileJson({ error: "Failed to update details" }, { status: 500 }, origin);
  }
}
