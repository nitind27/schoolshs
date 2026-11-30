import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireSchoolAuth, requireStudentAuth, AuthError } from "@/lib/auth";
import { ANNUAL_RESULT_SUBJECTS } from "@/lib/results/config";
import { computeStudentTotals, subjectFinalMarks } from "@/lib/results/calculations";
import { parseTermRemarks, type MarksSheetTermData } from "@/lib/results/marks-sheet-config";
import { combineTheoryInternal } from "@/lib/results/pragati-patrak";
import {
  computerTerms,
  componentTerms,
  finalTerm,
  hasComputerExams,
  isComputerSubject,
  isComputerTerm,
  parseExamTermMeta,
  readTermAbsent,
  readTermInternalScore,
  readTermScore,
  type ExamTermDef,
} from "@/lib/results/exam-terms";
import type { Student } from "@/generated/prisma/client";
import { compareRollNumbers } from "@/lib/attendance";

async function loadStudentsForExam(
  schoolId: string,
  exam: { standard: string | null; section: string | null; academicYear: string },
  filterStudentId: string | null,
  classId: string | null,
  resultStudentIds: string[],
) {
  if (filterStudentId) {
    const st = await prisma.student.findFirst({
      where: { id: filterStudentId, schoolId },
      include: { schoolClass: true },
    });
    return st ? [st] : [];
  }

  const seen = new Set<string>();
  const students: Student[] = [];

  const add = (list: (Student & { schoolClass?: unknown })[]) => {
    for (const s of list) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        students.push(s);
      }
    }
  };

  if (classId) {
    add(
      await prisma.student.findMany({
        where: { schoolId, classId, status: { not: "archived" } },
        orderBy: [{ rollNumber: "asc" }, { surname: "asc" }, { firstName: "asc" }],
        include: { schoolClass: true },
      }),
    );
  }

  const schoolClass = classId
    ? null
    : await prisma.schoolClass.findFirst({
        where: {
          schoolId,
          standard: exam.standard || undefined,
          section: exam.section || undefined,
          academicYear: exam.academicYear,
        },
      });

  if (schoolClass) {
    add(
      await prisma.student.findMany({
        where: { schoolId, classId: schoolClass.id, status: { not: "archived" } },
        orderBy: [{ rollNumber: "asc" }, { surname: "asc" }, { firstName: "asc" }],
        include: { schoolClass: true },
      }),
    );
  }

  if (students.length === 0 && exam.standard) {
    add(
      await prisma.student.findMany({
        where: {
          schoolId,
          status: { not: "archived" },
          standard: exam.standard,
          ...(exam.section ? { OR: [{ section: exam.section }, { section: null }, { section: "" }] } : {}),
        },
        orderBy: [{ rollNumber: "asc" }, { surname: "asc" }, { firstName: "asc" }],
        include: { schoolClass: true },
      }),
    );
  }

  if (resultStudentIds.length) {
    add(
      await prisma.student.findMany({
        where: { schoolId, id: { in: resultStudentIds }, status: { not: "archived" } },
        include: { schoolClass: true },
      }),
    );
  }

  return students.sort(
    (a, b) =>
      compareRollNumbers(a.rollNumber, b.rollNumber) ||
      a.surname.localeCompare(b.surname) ||
      a.firstName.localeCompare(b.firstName),
  );
}

function splitSemesterMarks(
  meta: ReturnType<typeof parseExamTermMeta>,
  term: MarksSheetTermData,
  annualMarks: number | null,
  subjectCode?: string | null,
  subjectName?: string | null,
) {
  const useComputer =
    isComputerSubject(subjectCode, subjectName) && hasComputerExams(meta);
  const comps = useComputer
    ? computerTerms(meta)
    : componentTerms(meta).filter((examTerm) => !isComputerTerm(examTerm));
  const secondComponent = comps[1];
  const second: ExamTermDef | null =
    secondComponent &&
    ((secondComponent.maxMarks || 0) > 0 || (secondComponent.internalMax || 0) > 0)
      ? secondComponent
      : useComputer
        ? null
        : finalTerm(meta);
  const firstExam = comps[0] || null;
  const theory1 = firstExam ? readTermScore(firstExam, term, null) : null;
  const internal1 = firstExam ? readTermInternalScore(firstExam, term) : null;
  const theory2 = second ? readTermScore(second, term, annualMarks) : null;
  const internal2 = second ? readTermInternalScore(second, term) : null;
  return {
    theory1,
    internal1,
    theory2,
    internal2,
    first: combineTheoryInternal(theory1, internal1),
    second: combineTheoryInternal(theory2, internal2),
    absent1: firstExam ? readTermAbsent(firstExam, term) : false,
    absent2: second ? readTermAbsent(second, term) : false,
  };
}

function termOutOf(term: ExamTermDef): number {
  return Math.max(
    0,
    Number(term.totalMax) ||
      (Number(term.maxMarks) || 0) + (Number(term.internalMax) || 0),
  );
}

/**
 * Build print-card marks from term remarks + annual column.
 * Mid-only classes (HS 11/12) store scores in remarks.scores[examKey]
 * while marksObtained stays 0 until the final exam is entered.
 */
function resolvePrintSubjectMarks(opts: {
  termMeta: ReturnType<typeof parseExamTermMeta>;
  termData: MarksSheetTermData;
  annualMarks: number | null;
  subjectMax: number;
  achievementMarks: number;
  graceMarks: number;
  isAbsent: boolean;
  subjectCode?: string | null;
  subjectName?: string | null;
  split: ReturnType<typeof splitSemesterMarks>;
}): {
  marksObtained: number | null;
  maxMarks: number;
  finalMarks: number | null;
} {
  if (opts.isAbsent) {
    return { marksObtained: 0, maxMarks: opts.subjectMax, finalMarks: 0 };
  }

  const useComputer =
    isComputerSubject(opts.subjectCode, opts.subjectName) &&
    hasComputerExams(opts.termMeta);
  const comps = useComputer
    ? computerTerms(opts.termMeta)
    : componentTerms(opts.termMeta).filter((t) => !isComputerTerm(t));
  const fin = useComputer ? null : finalTerm(opts.termMeta);

  const finalPaper = fin
    ? readTermScore(fin, opts.termData, opts.annualMarks)
    : opts.annualMarks != null && Number(opts.annualMarks) > 0
      ? Number(opts.annualMarks)
      : null;
  const finalInternal = fin
    ? readTermInternalScore(fin, opts.termData)
    : null;
  const hasFinal = finalPaper != null || finalInternal != null;

  if (hasFinal) {
    const obtained =
      Number(finalPaper || 0) + Number(finalInternal || 0);
    const max = fin ? termOutOf(fin) || opts.subjectMax : opts.subjectMax;
    return {
      marksObtained: obtained,
      maxMarks: max,
      finalMarks: subjectFinalMarks({
        marksObtained: obtained,
        achievementMarks: opts.achievementMarks,
        graceMarks: opts.graceMarks,
        maxMarks: max,
        isAbsent: false,
      }),
    };
  }

  // Mid / component exams only — sum whatever is entered
  let obtained = 0;
  let max = 0;
  let any = false;
  for (const c of comps) {
    const paper = readTermScore(c, opts.termData, null);
    const internal = readTermInternalScore(c, opts.termData);
    const absent = readTermAbsent(c, opts.termData);
    if (paper == null && internal == null && !absent) continue;
    any = true;
    obtained += absent ? 0 : Number(paper || 0) + Number(internal || 0);
    max += termOutOf(c);
  }

  // Fallback: any numeric score key in remarks
  if (!any) {
    const scores = opts.termData.scores || {};
    const values = Object.values(scores).filter(
      (v): v is number => typeof v === "number" && !Number.isNaN(v),
    );
    if (values.length) {
      any = true;
      obtained = values.reduce((s, v) => s + v, 0);
      max = opts.subjectMax || values.length * 100;
    }
  }

  if (!any) {
    return {
      marksObtained: null,
      maxMarks: opts.subjectMax,
      finalMarks: null,
    };
  }

  return {
    marksObtained: obtained,
    maxMarks: max || opts.subjectMax,
    finalMarks: subjectFinalMarks({
      marksObtained: obtained,
      achievementMarks: opts.achievementMarks,
      graceMarks: opts.graceMarks,
      maxMarks: max || opts.subjectMax,
      isAbsent: false,
    }),
  };
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const examId = searchParams.get("examId");
    const studentId = searchParams.get("studentId");
    const classId = searchParams.get("classId");

    if (!examId) return NextResponse.json({ error: "examId required" }, { status: 400 });

    let schoolId: string;
    let filterStudentId = studentId;

    try {
      const session = await requireSchoolAuth(["school_admin", "teacher", "clerk"]);
      schoolId = session.schoolId;
    } catch {
      const session = await requireStudentAuth();
      schoolId = session.schoolId!;
      filterStudentId = session.studentId;
    }

    const schoolRow = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { code: true, udiseCode: true, name: true },
    });
    const schoolCode = String(schoolRow?.code || schoolRow?.udiseCode || "").trim();

    const exam = await prisma.exam.findFirst({
      where: { id: examId, schoolId },
      include: { subjects: { orderBy: { sortOrder: "asc" } } },
    });
    if (!exam) return NextResponse.json({ error: "Not found" }, { status: 404 });

    // Always parse term meta — HS mid marks live in remarks.scores[termKey]
    // (e.g. "exam"), not only in marksObtained.
    const termMeta = parseExamTermMeta(exam.termMeta);

    const results = await prisma.examResult.findMany({
      where: { examId, ...(filterStudentId ? { studentId: filterStudentId } : {}) },
      include: { subject: true },
    });

    const resultStudentIds = [...new Set(results.map((r) => r.studentId))];

    const students = await loadStudentsForExam(
      schoolId,
      exam,
      filterStudentId,
      classId,
      resultStudentIds,
    );

    const reportCards = await prisma.reportCard.findMany({
      where: { examId, ...(filterStudentId ? { studentId: filterStudentId } : {}) },
      orderBy: [{ rank: "asc" }],
    });

    const settings = await prisma.schoolSettings.findUnique({ where: { schoolId } });

    // Many students have Child UID only on their General Register entry — use it as fallback
    const missingUid = students.filter((s) => !String(s.childUid || "").trim());
    const grUidByStudent = new Map<string, string>();
    const grUidByGr = new Map<string, string>();
    if (missingUid.length) {
      const grEntries = await prisma.generalRegisterEntry.findMany({
        where: {
          schoolId,
          NOT: { childUidDigits: "" },
          OR: [
            { studentId: { in: missingUid.map((s) => s.id) } },
            { grNumber: { in: missingUid.map((s) => s.grNumber || "").filter(Boolean) } },
          ],
        },
        select: { studentId: true, grNumber: true, childUidDigits: true },
        orderBy: { updatedAt: "desc" },
      });
      for (const e of grEntries) {
        if (e.studentId && !grUidByStudent.has(e.studentId)) grUidByStudent.set(e.studentId, e.childUidDigits);
        if (e.grNumber && !grUidByGr.has(e.grNumber)) grUidByGr.set(e.grNumber, e.childUidDigits);
      }
    }

    const cards = students.map((rawStudent) => {
      const student = String(rawStudent.childUid || "").trim()
        ? rawStudent
        : {
            ...rawStudent,
            childUid:
              grUidByStudent.get(rawStudent.id) ||
              (rawStudent.grNumber ? grUidByGr.get(rawStudent.grNumber) : undefined) ||
              rawStudent.childUid,
          };
      const studentResults = results.filter((r) => r.studentId === student.id);
      const rc = reportCards.find((r) => r.studentId === student.id);
      const printSubjects = exam.subjects.filter(
        (sub) => !isComputerSubject(sub.code, sub.name) || hasComputerExams(termMeta),
      );

      const subjectRows = printSubjects.map((sub) => {
        const r = studentResults.find((x) => x.subjectId === sub.id);
        const term = parseTermRemarks(r?.remarks);
        const scoreMap = term.scores || {};
        const pickScore = (...keys: string[]) => {
          for (const key of keys) {
            const v = scoreMap[key];
            if (typeof v === "number" && !Number.isNaN(v)) return v;
          }
          return null;
        };
        const split = splitSemesterMarks(
          termMeta,
          term,
          r?.marksObtained ?? null,
          sub.code,
          sub.name,
        );
        // Prefer structured term scores (mid1/exam/…) over legacy first/second fields
        const first =
          split.first ??
          term.first ??
          pickScore("first", "sem1", "term1", "પ્રથમ", "mid1", "exam");
        const second =
          split.second ??
          term.second ??
          pickScore("second", "sem2", "term2", "દ્વિતીય", "mid2");
        const formative = pickScore(
          "formative",
          "omr",
          "રચનાત્મક",
          "fa",
          "unit",
        );
        const internal =
          term.internal ?? pickScore("internal", "આંતરિક", "self", "selfstudy");

        const resolved = resolvePrintSubjectMarks({
          termMeta,
          termData: term,
          annualMarks: r?.marksObtained ?? null,
          subjectMax: sub.maxMarks,
          achievementMarks: r?.achievementMarks ?? 0,
          graceMarks: r?.graceMarks ?? 0,
          isAbsent: r?.isAbsent ?? false,
          subjectCode: sub.code,
          subjectName: sub.name,
          split,
        });

        return {
          subjectId: sub.id,
          name: sub.name,
          maxMarks: resolved.maxMarks,
          marksObtained: resolved.marksObtained,
          achievementMarks: r?.achievementMarks ?? 0,
          graceMarks: r?.graceMarks ?? 0,
          finalMarks: resolved.finalMarks,
          grade: r?.grade ?? null,
          letterGrade: term.letterGrade ?? r?.grade ?? null,
          first,
          second,
          theory1: split.theory1,
          internal1: split.internal1,
          theory2: split.theory2,
          internal2: split.internal2,
          absent1: split.absent1,
          absent2: split.absent2,
          formative,
          internal,
          isAbsent: r?.isAbsent ?? false,
        };
      });

      const numericForTotals = subjectRows
        .filter((row) => row.marksObtained != null || row.finalMarks != null || row.isAbsent)
        .map((row) => ({
          marksObtained: Number(row.marksObtained || 0),
          achievementMarks: row.achievementMarks || 0,
          graceMarks: row.graceMarks || 0,
          maxMarks: row.maxMarks,
          isAbsent: row.isAbsent,
        }));

      const totals = numericForTotals.length
        ? computeStudentTotals(numericForTotals)
        : rc
          ? {
              totalObtained: 0,
              totalAchievement: 0,
              totalGrace: 0,
              totalFinal: rc.totalMarks ?? 0,
              percentage: rc.percentage ?? 0,
              grade: rc.grade ?? "",
            }
          : null;

      return {
        student: { ...student, id: student.id },
        reportCard: rc,
        subjects: subjectRows,
        totals,
        hasMarks: subjectRows.some(
          (row) =>
            (row.marksObtained != null && Number(row.marksObtained) > 0) ||
            (row.finalMarks != null && Number(row.finalMarks) > 0) ||
            row.isAbsent ||
            row.first != null ||
            row.second != null,
        ),
      };
    });

    return NextResponse.json({
      exam,
      cards,
      settings,
      template: ANNUAL_RESULT_SUBJECTS,
      school: {
        code: schoolRow?.code || null,
        udiseCode: schoolRow?.udiseCode || schoolRow?.code || null,
        name: schoolRow?.name || null,
      },
    });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
