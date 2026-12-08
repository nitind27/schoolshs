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
  summarizeUpperPrimary404Term,
  upperPrimary404SessionForTerm,
} from "@/lib/results/pragati-patrak";
import { loadSchoolExamRules } from "@/lib/results/exam-stats";
import { formatBoardSeatNumber } from "@/lib/exam-seat-series";
import { createResultVerifyToken } from "@/lib/results/verify-token";
import { syncGrEntryForStudent } from "@/lib/gr-student-sync";
import { logStudentEdits, studentAuditLabel } from "@/lib/change-log";

export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  return mobileOptions(request.headers.get("origin"));
}

export async function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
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

    const examSeatAssignments = student.examSeatAssignments.map((assignment) => {
      const term = parseExamTermMeta(assignment.exam.termMeta).terms.find(
        (item) => item.key === assignment.termKey,
      );
      return {
        id: assignment.id,
        seatNumber: assignment.seatNumber,
        termKey: assignment.termKey,
        termLabelEn: term?.labelEn || assignment.termKey,
        termLabelGu: term?.labelGu || term?.labelEn || assignment.termKey,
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

    const examSummary = [];
    for (const [examId, rows] of resultsByExam) {
      const exam = rows[0]?.exam;
      if (!exam) continue;
      const meta = parseExamTermMeta(exam.termMeta);
      for (const term of meta.terms) {
        if (!term.published && !exam.isPublished) continue;
        const showSplit = termShowsInternalSplit(term);
        const paperMax = termEntryMax(term);
        const internalMax = resolveTermInternalMax(term);
        const schoolCode = student.school?.code || student.school?.udiseCode;
        const sessionKey = upperPrimary404SessionForTerm(term);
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
        const upperSummary = summarizeUpperPrimary404Term({
          schoolCode,
          standard: exam.standard || student.standard,
          session: sessionKey,
          subjects: subjectMarks,
        });
        const summary = upperSummary
          ? {
              obtained: upperSummary.obtained,
              max: upperSummary.max,
              percent: upperSummary.percent,
              grade: upperSummary.grade,
              result: upperSummary.result,
            }
          : summarizeTermMarks(subjectMarks, rules, term.passMarks);
        const verifyToken = student.schoolId
          ? await createResultVerifyToken({
              schoolId: student.schoolId,
              examId,
              studentId: student.id,
              termKey: term.key,
            })
          : undefined;
        examSummary.push({
          examId,
          verifyToken,
          examName: exam.name,
          academicYear: exam.academicYear,
          termKey: term.key,
          termLabelEn: term.labelEn,
          termLabelGu: term.labelGu,
          examDate: term.examDate,
          seatNumber: seatByExamTerm.get(`${examId}::${term.key}`) || "",
          obtained: summary.obtained,
          max: summary.max,
          percent: summary.percent,
          percentage: summary.percent,
          grade: summary.grade,
          result: summary.result,
          resultStatus: summary.result,
          pass: summary.result === "pass",
          fail: summary.result === "fail",
          subjects: subjectMarks.map((subject) => ({
            code: subject.code,
            name: subject.name,
            maxMarks: subject.maxMarks,
            marks: subject.marks,
            marksObtained: subject.marks ?? 0,
            isAbsent: subject.isAbsent,
          })),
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
        const fresh = summarizeUpperPrimary404Term({
          schoolCode,
          standard: rc.standard || student.standard,
          session: "sem1",
          subjects: examRows.map((row) => {
            const termData = parseTermRemarks(row.remarks);
            const first =
              termData.first ??
              (typeof termData.scores?.mid1 === "number" ? termData.scores.mid1 : null);
            return {
              code: row.subject?.code,
              name: row.subject?.name || "",
              maxMarks: row.subject?.maxMarks,
              marks: first,
              isAbsent: Boolean(termData.absent?.mid1) || row.isAbsent,
            };
          }),
        });
        const resStr = fresh?.resultGu || String(rc.result || "");
        const isFailCard =
          fresh?.result === "fail" ||
          resStr.includes("નાપાસ") ||
          /\bfail\b/i.test(resStr);
        return {
          ...rc,
          totalMarks: fresh && fresh.result !== "pending" ? fresh.obtained : rc.totalMarks,
          percentage: fresh && fresh.result !== "pending" ? fresh.percent : rc.percentage,
          grade: fresh && fresh.result !== "pending" ? fresh.grade : rc.grade,
          result: fresh && fresh.result !== "pending" ? fresh.resultGu : rc.result,
          rank: isFailCard ? null : rc.rank,
          verifyToken:
            rc.examId && student.schoolId
              ? await createResultVerifyToken({
                  schoolId: student.schoolId,
                  examId: rc.examId,
                  studentId: student.id,
                })
              : undefined,
        };
      }),
    );

    const examResultsForApp = student.examResults.map((row) => {
      const shown = displayMarksFromRemarks(row.remarks, row.marksObtained);
      return {
        ...row,
        marksObtained: shown.marksObtained,
        obtained: shown.marksObtained,
        first: shown.first,
        second: shown.second,
      };
    });

    return mobileJson(
      {
        student: {
          ...student,
          examResults: examResultsForApp,
          reportCards: reportCardsWithVerify,
          examSeatAssignments,
          examSummary,
          seatNumber: examSeatAssignments[0]?.seatNumber || "",
          examSeatNumber: examSeatAssignments[0]?.seatNumber || "",
          boardSeatNumber,
        },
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
