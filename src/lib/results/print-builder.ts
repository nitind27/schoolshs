import { prisma } from "@/lib/db";
import { ANNUAL_RESULT_SUBJECTS } from "@/lib/results/config";
import {
  assignRanks,
  computeResultStatus,
  computeStudentTotals,
  subjectFinalMarks,
} from "@/lib/results/calculations";
import { loadSchoolExamRules } from "@/lib/results/exam-stats";
import {
  isStd10SectionA,
  parseTermRemarks,
  type MarksSheetTermData,
} from "@/lib/results/marks-sheet-config";
import {
  combineStoredTermMarks,
  computerTerms,
  finalTerm,
  hasAnyComputerMarks,
  hasComputerExams,
  isComputerSubject,
  isComputerTerm,
  orderedComponentTerms,
  parseExamTermMeta,
  readTermAbsent,
  readTermInternalScore,
  readTermScore,
  resolveExamPassingMarks,
  resolveExamSubjectMaxMarks,
  resolveTermAttendanceForStudent,
  secondaryStd10TermMeta,
  secondaryStd9TermMeta,
  type ExamTermDef,
} from "@/lib/results/exam-terms";
import {
  ensureSecondaryGradeExamSubjects,
  ensureStd10ExamLanguageForSection,
  subjectsShareIdentity,
} from "@/lib/class-subjects";
import type { Student } from "@/generated/prisma/client";
import {
  buildPragatiSubjectRows,
  buildUpperPrimary404SubjectRowsFromResults,
  examSubjectDisplayRank,
  isUpperPrimary404Standard,
  pragatiSessionTotals,
} from "@/lib/results/pragati-patrak";
import { compareRollNumbers } from "@/lib/attendance";
import { createResultVerifyToken } from "@/lib/results/verify-token";
import {
  assignSectionSeatNumbers,
  isEarlierDivision,
  sectionCode,
} from "@/lib/exam-seat-series";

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
  // Legacy computer term meta mathi kadhi nakhyo hoy (template apply pachhi)
  // pan juuna scores remarks ma computer_* key ma padya hoy — e marks
  // result ma dekhayva joie (display only, DB unchanged). Sem1 tarike batao.
  if (isComputerSubject(subjectCode, subjectName) && !hasComputerExams(meta)) {
    const scores = term.scores || {};
    const orphanKey = Object.keys(scores).find(
      (k) =>
        k.toLowerCase().includes("computer") &&
        typeof scores[k] === "number" &&
        !Number.isNaN(scores[k] as number),
    );
    if (orphanKey) {
      const paper = scores[orphanKey] ?? null;
      const internal = term.internalScores?.[orphanKey] ?? null;
      const absent = Boolean(term.absent?.[orphanKey]);
      return {
        theory1: absent ? null : paper,
        internal1: absent ? null : internal,
        theory2: null,
        internal2: null,
        first: absent ? null : combineStoredTermMarks(paper, internal),
        second: null,
        absent1: absent,
        absent2: false,
      };
    }
  }
  // Semester order by key (mid1=પ્રથમ, mid2=દ્વિતીય) — stored order may be reversed,
  // which previously leaked પ્રથમ marks into the દ્વિતીય column.
  const comps = useComputer
    ? computerTerms(meta)
    : orderedComponentTerms(meta).filter((examTerm) => !isComputerTerm(examTerm));
  const secondComponent = comps[1];
  const second: ExamTermDef | null =
    secondComponent &&
    ((secondComponent.maxMarks || 0) > 0 || (secondComponent.internalMax || 0) > 0)
      ? secondComponent
      : useComputer
        ? null
        : finalTerm(meta);
  const firstExam = comps[0] || null;
  // Display-only reads — never writes DB. Paper + internal folded below.
  const theory1 = firstExam ? readTermScore(firstExam, term, null) : null;
  const internal1 = firstExam ? readTermInternalScore(firstExam, term) : null;
  const absent1 = firstExam ? readTermAbsent(firstExam, term) : false;
  const absent2 = second ? readTermAbsent(second, term) : false;
  const internal2 = second ? readTermInternalScore(second, term) : null;
  const hasExplicitSecond = Boolean(
    second &&
      (term.scores?.[second.key] != null ||
        term.scores?.[second.fieldKey] != null ||
        term.second != null ||
        internal2 != null ||
        absent2),
  );
  const hasFirstData = Boolean(
    theory1 != null ||
      internal1 != null ||
      absent1 ||
      term.first != null ||
      (firstExam && term.scores?.[firstExam.key] != null),
  );
  // Never mirror annual marksObtained into Second Exam when First Exam marks exist
  // without an explicit Second Exam score entry.
  const secondFallback = hasFirstData && !hasExplicitSecond ? null : annualMarks;
  const theory2 = second ? readTermScore(second, term, secondFallback) : null;
  return {
    theory1,
    internal1,
    theory2,
    internal2,
    // If marks exist → add internal when present (display only, no DB write)
    first: combineStoredTermMarks(theory1, internal1),
    second: combineStoredTermMarks(theory2, internal2),
    absent1,
    absent2,
  };
}

function termOutOf(term: ExamTermDef): number {
  return Math.max(
    0,
    Number(term.totalMax) ||
      (Number(term.maxMarks) || 0) + (Number(term.internalMax) || 0),
  );
}

function resolvePrintSubjectMarks(opts: {
  termMeta: ReturnType<typeof parseExamTermMeta>;
  termData: MarksSheetTermData;
  annualMarks: number | null;
  subjectMax: number;
  classSubjectMax?: number | null;
  selectedTermKey?: string | null;
  examContext?: {
    hasExplicitFinalScores: boolean;
    hasAnnualColumnMarks: boolean;
    activeCompsSum: number;
  };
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
  passMarks?: number | null;
} {
  if (opts.selectedTermKey) {
    const sel = opts.termMeta.terms.find((t) => t.key === opts.selectedTermKey);
    if (sel) {
      const selMax = opts.subjectMax === 0 ? 0 : termOutOf(sel) || opts.subjectMax;
      const selPass = sel.passMarks ?? null;
      const selAbsent = readTermAbsent(sel, opts.termData);
      if (opts.isAbsent || selAbsent) {
        return { marksObtained: 0, maxMarks: selMax, finalMarks: 0, passMarks: selPass };
      }
      const p = readTermScore(sel, opts.termData, sel.role === "final" ? opts.annualMarks : null);
      const i = readTermInternalScore(sel, opts.termData);
      if (p == null && i == null) {
        return { marksObtained: null, maxMarks: selMax, finalMarks: null, passMarks: selPass };
      }
      const got = Number(p || 0) + Number(i || 0);
      return {
        marksObtained: got,
        maxMarks: selMax,
        passMarks: selPass,
        finalMarks: subjectFinalMarks({
          marksObtained: got,
          achievementMarks: opts.achievementMarks,
          graceMarks: opts.graceMarks,
          maxMarks: selMax,
          isAbsent: false,
        }),
      };
    }
  }

  const useComputer =
    isComputerSubject(opts.subjectCode, opts.subjectName) &&
    hasComputerExams(opts.termMeta);
  const comps = useComputer
    ? computerTerms(opts.termMeta)
    : orderedComponentTerms(opts.termMeta).filter((t) => !isComputerTerm(t));
  const fin = useComputer ? null : finalTerm(opts.termMeta);
  const hasExplicitFinal = Boolean(
    !useComputer && opts.termMeta.terms.some((t) => t.role === "final"),
  );
  // Non-100 class max wins (e.g. 50). Class 100 is still used later as a
  // safe per-exam ceiling so year-sum (200) never becomes the subject max.
  const customClassMax =
    opts.classSubjectMax != null &&
    opts.classSubjectMax > 0 &&
    opts.classSubjectMax !== 100
      ? opts.classSubjectMax
      : 0;
  const classExamMax =
    opts.classSubjectMax != null && opts.classSubjectMax > 0
      ? opts.classSubjectMax
      : 0;
  const customExamSubjectMax =
    opts.subjectMax > 0 && opts.subjectMax !== 100 ? opts.subjectMax : 0;
  const ctx = opts.examContext;
  // Never treat First+Second year sum as subject max when a Final role exists
  // (404 Second Exam is the final — demoted extras must not show /200).
  const compsOnlyMax =
    ctx &&
    !hasExplicitFinal &&
    !ctx.hasExplicitFinalScores &&
    !ctx.hasAnnualColumnMarks &&
    ctx.activeCompsSum > 0
      ? ctx.activeCompsSum
      : 0;
  const configuredMax =
    opts.subjectMax === 0
      ? 0
      : customClassMax ||
        (hasExplicitFinal && fin ? termOutOf(fin) : 0) ||
        classExamMax ||
        customExamSubjectMax ||
        compsOnlyMax ||
        (comps[0] ? termOutOf(comps[0]) : 0) ||
        opts.subjectMax;
  const configuredPass =
    (hasExplicitFinal ? fin?.passMarks : undefined) ??
    comps[0]?.passMarks ??
    null;

  if (opts.isAbsent) {
    return {
      marksObtained: 0,
      maxMarks: configuredMax,
      finalMarks: 0,
      passMarks: configuredPass,
    };
  }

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
    const finOutOf = fin ? termOutOf(fin) : 0;
    const max =
      opts.subjectMax === 0
        ? 0
        : customClassMax ||
          (finOutOf > 0 ? finOutOf : 0) ||
          (customExamSubjectMax && !ctx?.hasExplicitFinalScores
            ? customExamSubjectMax
            : 0) ||
          configuredMax;
    return {
      marksObtained: obtained,
      maxMarks: max,
      passMarks: fin?.passMarks ?? configuredPass,
      finalMarks: subjectFinalMarks({
        marksObtained: obtained,
        achievementMarks: opts.achievementMarks,
        graceMarks: opts.graceMarks,
        maxMarks: max,
        isAbsent: false,
      }),
    };
  }

  let obtained = 0;
  let max = 0;
  let passSum = 0;
  let allHavePass = true;
  let any = false;
  for (const c of comps) {
    const paper = readTermScore(c, opts.termData, null);
    const internal = readTermInternalScore(c, opts.termData);
    const absent = readTermAbsent(c, opts.termData);
    if (paper == null && internal == null && !absent) continue;
    any = true;
    obtained += absent ? 0 : Number(paper || 0) + Number(internal || 0);
    max += termOutOf(c);
    if (c.passMarks != null && c.passMarks > 0) passSum += Number(c.passMarks);
    else allHavePass = false;
  }

  if (!any) {
    const scores = opts.termData.scores || {};
    const values = Object.values(scores).filter(
      (v): v is number => typeof v === "number" && !Number.isNaN(v),
    );
    if (values.length) {
      any = true;
      obtained = values.reduce((s, v) => s + v, 0);
      max = configuredMax || values.length * 100;
      allHavePass = false;
    }
  }

  if (!any) {
    return {
      marksObtained: null,
      maxMarks: configuredMax,
      finalMarks: null,
      passMarks: configuredPass,
    };
  }

  // If scheme has a Final exam, subject out-of stays that term's max (usually 100),
  // even when interim component marks are summed for display.
  const resolvedMax =
    opts.subjectMax === 0
      ? 0
      : hasExplicitFinal
        ? configuredMax || max
        : max || configuredMax;
  return {
    marksObtained: obtained,
    maxMarks: resolvedMax,
    passMarks: allHavePass && passSum > 0 ? passSum : configuredPass,
    finalMarks: subjectFinalMarks({
      marksObtained: obtained,
      achievementMarks: opts.achievementMarks,
      graceMarks: opts.graceMarks,
      maxMarks: resolvedMax,
      isAbsent: false,
    }),
  };
}

export async function buildExamPrintPayload(opts: {
  schoolId: string;
  examId: string;
  filterStudentId?: string | null;
  classId?: string | null;
  termKeyParam?: string | null;
  semParam?: string | null;
}) {
  const { schoolId, examId } = opts;
  const filterStudentId = opts.filterStudentId || null;
  const classId = opts.classId || null;
  const termKeyParam = opts.termKeyParam || "";
  const rawSem = (opts.semParam || "").trim().toLowerCase();
  const normalizedSem: "sem1" | "sem2" | "all" | "" =
    rawSem === "sem1" || rawSem === "sem2" || rawSem === "all" ? rawSem : "";

  const schoolRow = await prisma.school.findUnique({
    where: { id: schoolId },
    select: {
      code: true,
      udiseCode: true,
      name: true,
      address: true,
      city: true,
      taluka: true,
      district: true,
      phone: true,
      principalName: true,
    },
  });

  let exam = await prisma.exam.findFirst({
    where: { id: examId, schoolId },
    include: { subjects: { orderBy: { sortOrder: "asc" } } },
  });
  if (!exam) return null;

  const examStd = String(exam.standard || "")
    .trim()
    .replace(/^0+/, "");

  // Std 10 A–E: keep correct language (A→SAN, else HIN) and migrate marks
  // instead of wiping them when the elective was flipped.
  let std10KeepLang: "HIN" | "SAN" | null = null;
  if (examStd === "9" || examStd === "10") {
    if (examStd === "10") {
      let sectionForLang = exam.section;
      if (classId) {
        const cls = await prisma.schoolClass.findFirst({
          where: { id: classId, schoolId },
          select: { section: true, standard: true },
        });
        if (cls?.section) sectionForLang = cls.section;
      }
      std10KeepLang = await ensureStd10ExamLanguageForSection(examId, sectionForLang);
    }
    // PE + Drawing must appear on secondary print (esp. 10-A board-code sheets)
    await ensureSecondaryGradeExamSubjects(examId);
    exam = await prisma.exam.findFirst({
      where: { id: examId, schoolId },
      include: { subjects: { orderBy: { sortOrder: "asc" } } },
    });
    if (!exam) return null;
  }

  let termMeta = parseExamTermMeta(exam.termMeta);
  if (examStd === "9" || examStd === "10") {
    const scheme =
      examStd === "9" ? secondaryStd9TermMeta() : secondaryStd10TermMeta();
    const schemeMax = resolveExamSubjectMaxMarks(scheme);
    const liveMax = resolveExamSubjectMaxMarks(termMeta);
    if (liveMax !== schemeMax || termMeta.terms.every((t) => t.passMarks == null)) {
      termMeta = scheme;
    }
  }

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
    orderBy: [{ updatedAt: "desc" }],
  });

  const examRules = await loadSchoolExamRules(schoolId);
  const settings = await prisma.schoolSettings.findUnique({ where: { schoolId } });

  const resolvedClassIdForSubjects =
    classId ||
    (students[0] as { classId?: string | null } | undefined)?.classId ||
    null;
  const classSubjects = resolvedClassIdForSubjects
    ? await prisma.classSubject.findMany({
        where: { classId: resolvedClassIdForSubjects, isActive: true },
        select: { code: true, name: true, type: true, maxMarks: true },
        orderBy: { sortOrder: "asc" },
      })
    : [];
  const classSubMaxByCode = new Map<string, number>();
  const classSubMaxByName = new Map<string, number>();
  const classSubCodes = new Set<string>();
  const classSubNames = new Set<string>();
  for (const cs of classSubjects) {
    if (cs.code) classSubCodes.add(cs.code.trim().toUpperCase());
    if (cs.name) classSubNames.add(cs.name.trim());
    if (cs.type !== "grade" && cs.maxMarks > 0) {
      if (cs.code) classSubMaxByCode.set(cs.code.trim().toUpperCase(), cs.maxMarks);
      if (cs.name) classSubMaxByName.set(cs.name.trim(), cs.maxMarks);
    }
  }
  const restrictToClassSubjects = classSubjects.length > 0;

  const finTermForCtx = termMeta.terms.find((t) => t.role === "final") || null;
  const compTermsForCtx = orderedComponentTerms(termMeta).filter((t) => !isComputerTerm(t));
  const firstCompTerm = compTermsForCtx[0] || null;
  const secondCompTerm =
    compTermsForCtx[1] &&
    ((compTermsForCtx[1].maxMarks || 0) > 0 ||
      (compTermsForCtx[1].internalMax || 0) > 0)
      ? compTermsForCtx[1]
      : finTermForCtx;
  // Std 9–10 card title is પ્રથમ પરીક્ષા — default print = first exam (mid1) only,
  // not annual marksObtained / final. Explicit ?term= / ?sem= still wins.
  const forceFirstExamPrint =
    (examStd === "9" || examStd === "10") &&
    !termKeyParam &&
    !normalizedSem;
  const effectiveTermKey = forceFirstExamPrint
    ? firstCompTerm?.key || "mid1"
    : normalizedSem === "sem1"
      ? firstCompTerm?.key || "sem1"
      : normalizedSem === "sem2"
        ? secondCompTerm?.key || "sem2"
        : normalizedSem === "all"
          ? ""
          : termKeyParam;
  let hasExplicitFinalScores = false;
  let hasAnnualColumnMarks = false;
  const seenActiveCompKeys = new Set<string>();
  for (const r of results) {
    if (r.marksObtained != null && Number(r.marksObtained) > 0) {
      hasAnnualColumnMarks = true;
    }
    const td = parseTermRemarks(r.remarks);
    if (finTermForCtx) {
      const fp = readTermScore(finTermForCtx, td, null);
      const fi = readTermInternalScore(finTermForCtx, td);
      if (fp != null || fi != null || readTermAbsent(finTermForCtx, td)) {
        hasExplicitFinalScores = true;
      }
    }
    for (const c of compTermsForCtx) {
      const cp = readTermScore(c, td, null);
      const ci = readTermInternalScore(c, td);
      if (cp != null || ci != null || readTermAbsent(c, td)) {
        seenActiveCompKeys.add(c.key);
      }
    }
  }
  const activeCompsSum = compTermsForCtx
    .filter((c) => seenActiveCompKeys.has(c.key))
    .reduce((sum, c) => sum + termOutOf(c), 0);
  const examContext = {
    hasExplicitFinalScores,
    hasAnnualColumnMarks,
    activeCompsSum,
  };

  // Computer subject card ma tyare j ave jyare computer pariksha/marks hoy.
  // Legacy computer term meta mathi gayab hoy pan app thi nakhela computer
  // marks remarks ma hoy (computer_* ke mid keys) — to pan subject result ma
  // dekhayvu joie, gayab na thay. (Pehla: meta ma computer exam na hoy to
  // subject j drop thatu hatu — app na marks result ma avta j nahota.)
  const compSubjectIds = new Set(
    exam.subjects
      .filter((s) => isComputerSubject(s.code, s.name))
      .map((s) => s.id),
  );
  let computerSubjectHasData = hasAnyComputerMarks(termMeta);
  if (!computerSubjectHasData && compSubjectIds.size > 0) {
    for (const r of results) {
      if (!compSubjectIds.has(r.subjectId)) continue;
      if (r.marksObtained != null && Number(r.marksObtained) > 0) {
        computerSubjectHasData = true;
        break;
      }
      const td = parseTermRemarks(r.remarks);
      const scores = td.scores || {};
      if (
        td.first != null ||
        td.second != null ||
        Object.values(scores).some(
          (v) => typeof v === "number" && !Number.isNaN(v),
        )
      ) {
        computerSubjectHasData = true;
        break;
      }
    }
  }

  const studentIds = students.map((s) => s.id);
  const rcByStudent = new Map(reportCards.map((r) => [r.studentId, r]));

  const needPassIds = studentIds.filter((id) => !rcByStudent.get(id)?.passNumber?.trim());
  const fallbackPassByStudent = new Map<string, string>();
  if (needPassIds.length && exam.academicYear) {
    const yearCards = await prisma.reportCard.findMany({
      where: {
        studentId: { in: needPassIds },
        academicYear: exam.academicYear,
        passNumber: { not: null },
      },
      select: { studentId: true, passNumber: true },
      orderBy: { updatedAt: "desc" },
    });
    for (const yc of yearCards) {
      const pn = yc.passNumber?.trim();
      if (pn && !fallbackPassByStudent.has(yc.studentId)) {
        fallbackPassByStudent.set(yc.studentId, pn);
      }
    }
  }

  // Dynamic school exam seat numbers from ExamSeatAssignment (e.g. continuous 6-A -> 8-B series)
  const seatNumberByStudent = new Map<string, string>();
  if (studentIds.length) {
    const examSeats = await prisma.examSeatAssignment.findMany({
      where: { schoolId, studentId: { in: studentIds } },
      select: { examId: true, studentId: true, termKey: true, seatNumber: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
    });
    const byStudent = new Map<string, typeof examSeats>();
    for (const row of examSeats) {
      const list = byStudent.get(row.studentId) || [];
      list.push(row);
      byStudent.set(row.studentId, list);
    }
    const preferredTerms = [
      effectiveTermKey,
      secondCompTerm?.key,
      firstCompTerm?.key,
      finTermForCtx?.key,
      "final",
      "mid2",
      "mid1",
    ].filter((k): k is string => Boolean(k));

    for (const sid of studentIds) {
      const rows = byStudent.get(sid);
      if (!rows?.length) continue;
      const sameExam = rows.filter((r) => r.examId === exam.id);
      const pool = sameExam.length ? sameExam : rows;
      let picked: (typeof rows)[number] | undefined;
      for (const tk of preferredTerms) {
        picked = pool.find((r) => r.termKey === tk && r.seatNumber?.trim());
        if (picked) break;
      }
      if (!picked) {
        picked = pool.find((r) => r.seatNumber?.trim());
      }
      if (picked?.seatNumber?.trim()) {
        seatNumberByStudent.set(sid, picked.seatNumber.trim());
      }
    }
  }

  // Class-wise exam seat series fallback — same numbers as the Exam Seat
  // Numbers page (saved assignment wins; otherwise the continuous series
  // 6-A → 6-B → 7-A … by roll). Never fall back to roll number for પરીક્ષા નં.
  {
    const classIdOf = (s: (typeof students)[number]) =>
      (s as { classId?: string | null }).classId ||
      (s as { schoolClass?: { id?: string } | null }).schoolClass?.id ||
      "";
    const distinctClassIds = [
      ...new Set(students.map(classIdOf).filter(Boolean)),
    ];
    if (distinctClassIds.length) {
      const yearClasses = await prisma.schoolClass.findMany({
        where: { schoolId, academicYear: exam.academicYear },
        select: { id: true, standard: true, section: true, stream: true, name: true },
      });
      const classById = new Map(yearClasses.map((c) => [c.id, c]));
      for (const cid of distinctClassIds) {
        const schoolClass = classById.get(cid);
        if (!schoolClass) continue;
        const earlierIds = yearClasses
          .filter((c) => c.id !== cid && isEarlierDivision(schoolClass, c))
          .map((c) => c.id);
        const offset = earlierIds.length
          ? await prisma.student.count({
              where: {
                schoolId,
                classId: { in: earlierIds },
                status: { not: "archived" },
              },
            })
          : 0;
        const classStudents = await prisma.student.findMany({
          where: { schoolId, classId: cid, status: { not: "archived" } },
          select: { id: true, rollNumber: true },
        });
        const suggested = assignSectionSeatNumbers(classStudents, {
          section: sectionCode(schoolClass.section, schoolClass.name),
          offset,
        });
        for (const s of students) {
          if (classIdOf(s) !== cid) continue;
          if (seatNumberByStudent.has(s.id)) continue;
          const seat = suggested[s.id];
          if (seat) seatNumberByStudent.set(s.id, seat);
        }
      }
    }
  }

  // NOTE: Card par hajri (વર્ષ દરમ્યાન ... દિવસ હાજર) SIRF pariksha-mujab
  // hajri (/results/attendance → termMeta.termAttendance + ReportCard sync)
  // se aayegi. Monthly attendance (StudentAttendanceMonth) ka fallback
  // yahan band hai — wahan na bhari hoy to card par blank dikhega.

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

  const schoolCode404 = schoolRow?.code || schoolRow?.udiseCode || "";
  const isUpper404 = isUpperPrimary404Standard(schoolCode404, examStd);

  const cards = await Promise.all(
    students.map(async (rawStudent) => {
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
      const secondaryTailRank = (s: {
        code: string | null;
        name: string;
        sortOrder: number;
      }) => {
        const key = String(s.code || "").toUpperCase();
        if (key === "PE" || /શા\.?\s*શિક્ષણ|physical/i.test(s.name)) return 800;
        if (key === "ART" || /ચિત્ર/i.test(s.name)) return 810;
        if (isComputerSubject(s.code, s.name)) return 820;
        return s.sortOrder;
      };
      const printSubjects = [...exam.subjects]
        .filter((sub) => {
          // Only subjects managed on this class sheet — never leftover exam junk.
          if (restrictToClassSubjects) {
            const code = String(sub.code || "").trim().toUpperCase();
            const name = String(sub.name || "").trim();
            const onClass =
              (code && classSubCodes.has(code)) ||
              (name && classSubNames.has(name)) ||
              classSubjects.some((cs) =>
                subjectsShareIdentity(
                  { code: sub.code, name: sub.name },
                  { code: cs.code, name: cs.name },
                ),
              );
            if (!onClass) return false;
          }
          // Skip empty grade shells (max 0) unless class explicitly keeps them
          if (Number(sub.maxMarks) === 0) {
            const classType = classSubjects.find(
              (cs) =>
                (sub.code &&
                  cs.code.trim().toUpperCase() ===
                    String(sub.code).trim().toUpperCase()) ||
                cs.name.trim() === String(sub.name || "").trim(),
            )?.type;
            if (classType === "grade") {
              // keep grade subjects that are on the class sheet
            } else if (!classType) {
              return false;
            }
          }
          if (!isUpper404 && isComputerSubject(sub.code, sub.name) && !computerSubjectHasData) {
            return false;
          }
          // Std 10: only print the section language (10-A Sanskrit, else Hindi)
          if (std10KeepLang) {
            const code = String(sub.code || "").trim().toUpperCase();
            const name = String(sub.name || "");
            const isHin = code === "HIN" || /હિન્દી|hindi/i.test(name);
            const isSan = code === "SAN" || /સંસ્કૃત|sanskrit/i.test(name);
            if (isHin || isSan) {
              if (std10KeepLang === "SAN") return isSan;
              return isHin;
            }
          }
          return true;
        })
        .sort((a, b) =>
          isUpper404
            ? examSubjectDisplayRank(a) - examSubjectDisplayRank(b)
            : secondaryTailRank(a) - secondaryTailRank(b),
        );

      const resultLooksEmpty = (row: (typeof studentResults)[number] | undefined) =>
        !row ||
        (row.marksObtained == null &&
          !row.remarks &&
          !row.isAbsent &&
          !(Number(row.achievementMarks) > 0) &&
          !(Number(row.graceMarks) > 0));

      const subjectRows = printSubjects.map((sub) => {
        let r = studentResults.find((x) => x.subjectId === sub.id);
        // Fallback: same subject under board code / alias (SCI↔15, SS↔12, HIN↔SAN…)
        if (resultLooksEmpty(r)) {
          const sibling = studentResults.find((x) => {
            if (x.subjectId === sub.id) return false;
            if (resultLooksEmpty(x)) return false;
            return subjectsShareIdentity(
              { code: sub.code, name: sub.name },
              { code: x.subject?.code, name: x.subject?.name },
            );
          });
          if (sibling) r = sibling;
        }
        // Language elective fallback after Hindi↔Sanskrit flip
        if (
          std10KeepLang &&
          resultLooksEmpty(r)
        ) {
          const sibling = studentResults.find((x) => {
            if (x.subjectId === sub.id) return false;
            const c = String(x.subject?.code || "").trim().toUpperCase();
            const n = String(x.subject?.name || "");
            return c === "HIN" || c === "SAN" || /હિન્દી|hindi|સંસ્કૃત|sanskrit/i.test(n);
          });
          if (sibling) r = sibling;
        }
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
        // Display: paper + internal always added (DB unchanged)
        const firstPaper =
          split.theory1 ??
          term.first ??
          pickScore(
            "first",
            "sem1",
            "term1",
            "પ્રથમ",
            "mid1",
            "exam",
            "exam_1",
            "exam1",
          );
        const firstInternal = split.internal1;
        let first =
          combineStoredTermMarks(firstPaper, firstInternal) ??
          split.first ??
          (firstPaper != null ? Number(firstPaper) : null);
        const secondPaper =
          split.theory2 ??
          term.second ??
          pickScore("second", "sem2", "term2", "દ્વિતીય", "mid2", "exam_2", "exam2");
        const secondInternal = split.internal2;
        let second =
          combineStoredTermMarks(secondPaper, secondInternal) ??
          split.second ??
          (secondPaper != null ? Number(secondPaper) : null);
        // Last resort: any numeric score in remarks (exam_1 / custom keys)
        if (first == null && second == null) {
          const scoreVals = Object.entries(scoreMap)
            .filter(([, v]) => typeof v === "number" && !Number.isNaN(v))
            .map(([k, v]) => ({ k: k.toLowerCase(), v: Number(v) }));
          const firstHit =
            scoreVals.find((x) => /exam_?1|mid1|first|sem1|પ્રથમ/.test(x.k)) ||
            scoreVals[0];
          const secondHit = scoreVals.find((x) =>
            /exam_?2|mid2|second|sem2|દ્વિતીય/.test(x.k),
          );
          if (firstHit) first = firstHit.v;
          if (secondHit) second = secondHit.v;
        }
        const formative = pickScore(
          "formative",
          "omr",
          "રચનાત્મક",
          "fa",
          "unit",
        );
        const internal =
          term.internal ?? pickScore("internal", "આંતરિક", "self", "selfstudy");

        const classSubMax =
          (sub.code
            ? classSubMaxByCode.get(sub.code.trim().toUpperCase())
            : undefined) ??
          (sub.name ? classSubMaxByName.get(sub.name.trim()) : undefined) ??
          null;

        // પ્રથમ પરીક્ષા card: only mid1 paper marks — no annual achievement/grace mix-in
        const printAchievement = forceFirstExamPrint
          ? 0
          : r?.achievementMarks ?? 0;
        const printGrace = forceFirstExamPrint ? 0 : r?.graceMarks ?? 0;

        const resolved = resolvePrintSubjectMarks({
          termMeta,
          termData: term,
          annualMarks: r?.marksObtained ?? null,
          subjectMax: sub.maxMarks,
          classSubjectMax: classSubMax,
          selectedTermKey: effectiveTermKey || null,
          examContext,
          achievementMarks: printAchievement,
          graceMarks: printGrace,
          isAbsent: r?.isAbsent ?? false,
          subjectCode: sub.code,
          subjectName: sub.name,
          split,
        });

        const schemeMax =
          sub.maxMarks === 0
            ? 0
            : resolveExamSubjectMaxMarks(termMeta, sub.code, sub.name);
        const schemePass = resolveExamPassingMarks(termMeta, examRules);
        // Managed class/exam subject max wins for result print (50 vs 100 etc.).
        const managedSubjectMax =
          classSubMax ||
          (sub.maxMarks > 0 && sub.maxMarks !== 100 ? sub.maxMarks : 0) ||
          (sub.maxMarks > 0 ? sub.maxMarks : 0);
        // First exam out-of = mid1 max (80 for Std 10), not annual/year sum
        const firstExamMax =
          forceFirstExamPrint && firstCompTerm
            ? termOutOf(firstCompTerm) || schemeMax
            : 0;
        const printMax = forceFirstExamPrint
          ? firstExamMax ||
            (resolved.maxMarks > 0 ? resolved.maxMarks : schemeMax)
          : managedSubjectMax > 0
            ? managedSubjectMax
            : resolved.maxMarks === 100 && schemeMax > 0 && schemeMax !== 100
              ? schemeMax
              : resolved.maxMarks > 0
                ? resolved.maxMarks
                : schemeMax;
        const printPass = forceFirstExamPrint
          ? firstCompTerm?.passMarks ?? schemePass
          : resolved.passMarks != null && Number(resolved.passMarks) > 0
            ? resolved.passMarks
            : schemePass;

        return {
          subjectId: sub.id,
          name: sub.name,
          code: sub.code,
          maxMarks: printMax,
          passMarks: printPass ?? null,
          marksObtained: r?.isAbsent
            ? 0
            : resolved.marksObtained != null && Number(resolved.marksObtained) > 0
              ? resolved.marksObtained
              : normalizedSem === "sem2"
                ? (second ?? resolved.marksObtained)
                : normalizedSem === "sem1"
                  ? (first ?? resolved.marksObtained)
                  : (first ?? second ?? resolved.marksObtained),
          achievementMarks: printAchievement,
          graceMarks: printGrace,
          finalMarks: resolved.finalMarks,
          grade: r?.grade ?? null,
          letterGrade: term.letterGrade ?? r?.grade ?? null,
          first: normalizedSem === "sem2" ? null : first,
          second: normalizedSem === "sem1" ? null : second,
          theory1: normalizedSem === "sem2" ? null : split.theory1,
          internal1: normalizedSem === "sem2" ? null : split.internal1,
          theory2: normalizedSem === "sem1" ? null : split.theory2,
          internal2: normalizedSem === "sem1" ? null : split.internal2,
          absent1: normalizedSem === "sem2" ? false : split.absent1,
          absent2: normalizedSem === "sem1" ? false : split.absent2,
          formative,
          internal,
          isAbsent: r?.isAbsent ?? false,
        };
      });

      // School 24261004405 (Std 9–10): વિજ્ઞાન ane વિજ્ઞાન અને ટેક્નોલોજી ek
      // j subject chhe — exam ma bane naam na rows repeat thay chhe, etle
      // canonical naam par merge (marks wali row jeetse). ચિત્રકલા → ચિત્રકામ.
      // (સામાજિક વિજ્ઞાન alag subject chhe — ene merge na karo.)
      if (
        (schoolRow?.code || schoolRow?.udiseCode || "") === "24261004405" &&
        (examStd === "9" || examStd === "10")
      ) {
        const canonicalName = (name: string): string => {
          const compact = name.trim().replace(/\s+/g, " ");
          const lower = compact.toLowerCase();
          if (
            compact === "સામાજિક વિજ્ઞાન" ||
            compact === "સામાજીક વિજ્ઞાન" ||
            lower === "social science" ||
            lower === "ss"
          ) {
            return "સામાજિક વિજ્ઞાન";
          }
          if (
            compact === "વિજ્ઞાન" ||
            compact === "વિજ્ઞાન અને ટેક્નોલોજી" ||
            lower === "science" ||
            lower === "science and technology" ||
            lower === "sci"
          ) {
            return "વિજ્ઞાન અને ટેક્નોલોજી";
          }
          if (compact.includes("ચિત્રકલા")) {
            return compact.replace(/ચિત્રકલા/g, "ચિત્રકામ");
          }
          return compact;
        };
        const byLabel = new Map<string, (typeof subjectRows)[number]>();
        const order: string[] = [];
        for (const row of subjectRows) {
          const label = canonicalName(row.name);
          const existing = byLabel.get(label);
          if (!existing) {
            byLabel.set(label, { ...row, name: label });
            order.push(label);
            continue;
          }
          const rowHasMarks =
            row.finalMarks != null || row.marksObtained != null || row.isAbsent;
          const existingHasMarks =
            existing.finalMarks != null ||
            existing.marksObtained != null ||
            existing.isAbsent;
          const winner = rowHasMarks && !existingHasMarks ? row : existing;
          const loser = winner === row ? existing : row;
          byLabel.set(label, {
            ...loser,
            ...winner,
            name: label,
            subjectId: winner.subjectId,
            maxMarks: Math.max(
              Number(winner.maxMarks || 0),
              Number(loser.maxMarks || 0),
            ),
          });
        }
        subjectRows.splice(
          0,
          subjectRows.length,
          ...order.map((label) => byLabel.get(label)!),
        );
      }

      const numericForTotals = subjectRows
        .filter((row) => row.marksObtained != null || row.finalMarks != null || row.isAbsent)
        .map((row) => ({
          marksObtained: Number(row.marksObtained || 0),
          achievementMarks: row.achievementMarks || 0,
          graceMarks: row.graceMarks || 0,
          maxMarks: row.maxMarks,
          passMarks: row.passMarks,
          isAbsent: row.isAbsent,
        }));

      const hasMarks = subjectRows.some(
        (row) =>
          (row.marksObtained != null && Number(row.marksObtained) > 0) ||
          (row.finalMarks != null && Number(row.finalMarks) > 0) ||
          row.isAbsent ||
          row.first != null ||
          row.second != null,
      );

      const totals =
        hasMarks && numericForTotals.length
          ? computeStudentTotals(numericForTotals, examRules)
          : hasMarks && rc?.totalMarks != null
            ? {
                totalObtained: 0,
                totalAchievement: 0,
                totalGrace: 0,
                totalFinal: rc.totalMarks,
                percentage: rc.percentage ?? 0,
                grade: rc.grade ?? "",
              }
            : null;

      const computedResult =
        hasMarks && totals && numericForTotals.length
          ? computeResultStatus(
              totals.percentage,
              totals.totalGrace,
              examRules,
              numericForTotals,
            )
          : null;

      const termAttendance = resolveTermAttendanceForStudent(termMeta, student.id, {
        present: rc?.attendancePresent ?? null,
        total: rc?.attendanceTotal ?? null,
      });
      const activeScopeAttendance =
        normalizedSem === "sem1"
          ? termAttendance.sem1
          : normalizedSem === "sem2"
            ? termAttendance.sem2
            : effectiveTermKey && termAttendance.byTerm[effectiveTermKey]
              ? termAttendance.byTerm[effectiveTermKey]
              : termAttendance.annual;
      const examSeatNumber = seatNumberByStudent.get(student.id) || null;
      const resolvedPassNumber =
        examSeatNumber || rc?.passNumber?.trim() || fallbackPassByStudent.get(student.id) || null;
      const resolvedAttendanceTotal =
        activeScopeAttendance.total ?? rc?.attendanceTotal ?? null;
      const resolvedAttendancePresent =
        activeScopeAttendance.present ?? rc?.attendancePresent ?? null;
      // Card par chhapato result HAMESHA fresh computed j hovo joie — saved
      // ReportCard.result juno hoi shake (marks badlaya pachhi / juna pass-rule
      // vakhte banelo), jethi filter (resultStatus) pass kahe pan card par
      // "નાપાસ" chhapay evu thatu hatu. computedResult hoy to e j final.
      const upperSession =
        normalizedSem === "sem2" ? "sem2" : normalizedSem === "all" ? "annual" : "sem1";
      const upperTotals = isUpper404
        ? pragatiSessionTotals(
            buildPragatiSubjectRows(
              subjectRows.map((row) => ({
                name: row.name,
                code: row.code,
                maxMarks: row.maxMarks,
                first: row.first,
                second: row.second,
                absent1: row.absent1,
                absent2: row.absent2,
              })),
              {
                schoolCode: schoolCode404,
                standard: examStd,
                examTerm: upperSession === "annual" ? "all" : upperSession,
              },
            ),
            upperSession,
            schoolCode404,
            examStd,
          )
        : null;
      const upperResult = upperTotals?.result || "";
      const resolvedTotals =
        upperTotals && upperTotals.percentage != null
          ? {
              totalObtained: upperTotals.obtained,
              totalAchievement: 0,
              totalGrace: 0,
              totalFinal: upperTotals.obtained,
              maxMarks: upperTotals.max,
              percentage: upperTotals.percentage,
              grade: upperTotals.grade,
            }
          : totals;
      const resolvedResult =
        upperResult === "પાસ"
          ? "પાસ થાય છે"
          : upperResult === "નાપાસ"
            ? "નાપાસ થાય છે"
            : computedResult || rc?.result?.trim() || null;

      const verifyTermKey =
        effectiveTermKey ||
        (isUpper404 && normalizedSem !== "all" ? firstCompTerm?.key || "mid1" : undefined);
      const verifyToken = await createResultVerifyToken({
        schoolId,
        examId: exam.id,
        studentId: student.id,
        termKey: verifyTermKey || undefined,
      });

      // Authoritative pass/fail for THIS print scope — same computation used
      // for rank eligibility. UI filters must use this, never guess client-side.
      const resultStatus: "pass" | "fail" | "pending" =
        upperResult === "પાસ"
          ? "pass"
          : upperResult === "નાપાસ"
            ? "fail"
            : !hasMarks
              ? "pending"
              : computedResult
                ? computedResult === "નાપાસ થાય છે"
                  ? "fail"
                  : "pass"
                : resolvedResult?.includes("નાપાસ")
                  ? "fail"
                  : resolvedResult?.includes("પાસ")
                    ? "pass"
                    : "pending";

      return {
        student: { ...student, id: student.id, examSeatNumber },
        verifyToken,
        resultStatus,
        reportCard:
          rc ||
          resolvedPassNumber ||
          resolvedAttendanceTotal != null ||
          resolvedAttendancePresent != null ||
          termAttendance.sem1.total != null ||
          termAttendance.sem2.total != null ||
          resolvedResult
            ? {
                ...(rc || {}),
                passNumber: resolvedPassNumber,
                attendanceTotal: resolvedAttendanceTotal,
                attendancePresent: resolvedAttendancePresent,
                termAttendance,
                result: resolvedResult,
                rank: rc?.rank ?? null,
              }
            : null,
        subjects: subjectRows,
        totals: resolvedTotals,
        hasMarks,
      };
    }),
  );

  // Rank is ALWAYS managed class-wise (દરેક વર્ગનો રેન્ક પોતાના વર્ગમાં જ):
  // saved ReportCard.rank may have been computed exam-wide at publish time, so
  // recompute here per class group and override it on every printed card.
  {
    const rankMap = new Map<string, number>();
    const classKeyOf = (s: { classId?: string | null; standard?: string | null; section?: string | null }) =>
      s.classId || `${s.standard || ""}|${s.section || ""}`;
    // Rank sirf unhi ko milega jo HAR subject me pass hain — fail student ko
    // rank nahi milega aur woh rank counting me bhi nahi gina jayega.
    const isPassCard = (c: (typeof cards)[number]): boolean => c.resultStatus === "pass";
    if (!filterStudentId) {
      const groups = new Map<string, { studentId: string; percentage: number; totalFinal: number }[]>();
      for (const c of cards) {
        if (!c.hasMarks || !c.totals) continue;
        if (!isPassCard(c)) continue;
        const key = classKeyOf(c.student as { classId?: string | null; standard?: string | null; section?: string | null });
        const list = groups.get(key) || [];
        list.push({
          studentId: c.student.id,
          percentage: c.totals.percentage,
          totalFinal: c.totals.totalFinal,
        });
        groups.set(key, list);
      }
      for (const list of groups.values()) {
        for (const r of assignRanks(list)) {
          rankMap.set(r.studentId, r.rank);
        }
      }
    } else {
      const allExamResults = await prisma.examResult.findMany({
        where: { examId },
        include: { subject: true },
      });
      const byStudent = new Map<string, typeof allExamResults>();
      for (const row of allExamResults) {
        const list = byStudent.get(row.studentId) || [];
        list.push(row);
        byStudent.set(row.studentId, list);
      }
      // Single-student print: rank must still be within the student's OWN class,
      // not across every class/division that has results in this exam.
      const targetStudent = cards[0]?.student as
        | { classId?: string | null; standard?: string | null; section?: string | null }
        | undefined;
      const targetClassKey = targetStudent ? classKeyOf(targetStudent) : "";
      const classRows = await prisma.student.findMany({
        where: { schoolId, id: { in: [...byStudent.keys()] } },
        select: { id: true, classId: true, standard: true, section: true },
      });
      const classKeyByStudent = new Map(classRows.map((s) => [s.id, classKeyOf(s)]));

      const schoolCode404 = schoolRow?.code || schoolRow?.udiseCode || "";
      const isUpper404 = isUpperPrimary404Standard(schoolCode404, examStd);
      const upperSession =
        normalizedSem === "sem2" ? "sem2" : normalizedSem === "all" ? "annual" : "sem1";
      const rankable: { studentId: string; percentage: number; totalFinal: number }[] = [];
      for (const [sid, rows] of byStudent) {
        if (targetClassKey && classKeyByStudent.get(sid) !== targetClassKey) continue;
        if (isUpper404) {
          const pRows = buildUpperPrimary404SubjectRowsFromResults(rows, {
            schoolCode: schoolCode404,
            standard: examStd,
            termMeta,
            examTerm: upperSession === "annual" ? "all" : upperSession,
          });
          if (!pRows?.length) continue;
          const uTot = pragatiSessionTotals(pRows, upperSession, schoolCode404, examStd);
          if (uTot.percentage == null || uTot.result !== "પાસ") continue;
          rankable.push({
            studentId: sid,
            percentage: uTot.percentage,
            totalFinal: uTot.obtained,
          });
          continue;
        }
        const resolvedInputs = rows.map((r) => {
          const td = parseTermRemarks(r.remarks);
          const sp = splitSemesterMarks(
            termMeta,
            td,
            r.marksObtained ?? null,
            r.subject.code,
            r.subject.name,
          );
          const cMax =
            (r.subject.code
              ? classSubMaxByCode.get(r.subject.code.trim().toUpperCase())
              : undefined) ??
            (r.subject.name
              ? classSubMaxByName.get(r.subject.name.trim())
              : undefined) ??
            null;
          const res = resolvePrintSubjectMarks({
            termMeta,
            termData: td,
            annualMarks: r.marksObtained ?? null,
            subjectMax: r.subject.maxMarks,
            classSubjectMax: cMax,
            selectedTermKey: effectiveTermKey || null,
            examContext,
            achievementMarks: r.achievementMarks ?? 0,
            graceMarks: r.graceMarks ?? 0,
            isAbsent: r.isAbsent ?? false,
            subjectCode: r.subject.code,
            subjectName: r.subject.name,
            split: sp,
          });
          return {
            marksObtained: Number(res.marksObtained || 0),
            achievementMarks: r.achievementMarks ?? 0,
            graceMarks: r.graceMarks ?? 0,
            maxMarks: res.maxMarks,
            isAbsent: r.isAbsent,
            hasData:
              res.marksObtained != null ||
              res.finalMarks != null ||
              r.isAbsent,
          };
        });
        const activeInputs = resolvedInputs.filter((x) => x.hasData);
        if (!activeInputs.length) continue;
        const t = computeStudentTotals(activeInputs, examRules);
        // Fail (koi subject me napas) → rank pool me count hi nahi hoga
        if (computeResultStatus(t.percentage, t.totalGrace, examRules, activeInputs) === "નાપાસ થાય છે") continue;
        rankable.push({
          studentId: sid,
          percentage: t.percentage,
          totalFinal: t.totalFinal,
        });
      }
      for (const r of assignRanks(rankable)) {
        rankMap.set(r.studentId, r.rank);
      }
    }
    for (const c of cards) {
      // rankMap me sirf pass students hain — fail / no-marks ko rank null milega
      // (purana saved rank bhi clear ho jayega)
      const r = rankMap.get(c.student.id) ?? null;
      if (c.reportCard) {
        if (c.reportCard.rank !== r) {
          c.reportCard = { ...c.reportCard, rank: r };
        }
        continue;
      }
      if (r == null) continue;
      // Class-wise pass-only rank always wins over the saved (exam-wide) rank
      c.reportCard = {
        passNumber: null,
        attendanceTotal: null,
        attendancePresent: null,
        termAttendance: {
          byTerm: {},
          sem1: { present: null, total: null },
          sem2: { present: null, total: null },
          annual: { present: null, total: null },
        },
        result: null,
        rank: r,
      };
    }
  }

  return {
    exam,
    cards,
    settings,
    template: ANNUAL_RESULT_SUBJECTS,
    school: {
      code: schoolRow?.code || null,
      udiseCode: schoolRow?.udiseCode || schoolRow?.code || null,
      name: schoolRow?.name || null,
      address: schoolRow?.address || null,
      city: schoolRow?.city || null,
      taluka: schoolRow?.taluka || null,
      district: schoolRow?.district || null,
      phone: schoolRow?.phone || null,
      principalName: schoolRow?.principalName || null,
    },
  };
}
