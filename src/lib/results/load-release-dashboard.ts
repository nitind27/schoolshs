import "server-only";

import { prisma } from "@/lib/db";
import { buildExamPrintPayload } from "@/lib/results/print-builder";
import { loadSchoolExamRules, normalizeResultCategory } from "@/lib/results/exam-stats";
import {
  buildStudentTermRows,
  componentTerms,
  finalTerm,
  getTerm,
  isComputerTerm,
  isValidTermKey,
  parseExamTermMeta,
  SONGADH_HS_SCHOOL_CODE,
} from "@/lib/results/exam-terms";
import { getClassMarksSheetConfig } from "@/lib/class-subjects";
import { requiredMarksForTotal } from "@/lib/results/exam-rules";
import { ANNUAL_RESULT_SUBJECTS } from "@/lib/results/config";
import {
  UPPER_PRIMARY_404_PASS_OUT_OF_100,
  buildPragatiSubjectRows,
  combineTheoryInternal,
  isUpperPrimary404Standard,
  pragatiSessionTotals,
  shouldUsePragatiPatrakResult,
  type PragatiExamTermScope,
} from "@/lib/results/pragati-patrak";
import { CERTIFICATE_PACK_BRANDS } from "@/lib/certificates/school-brand";
import { SCHOOL_LOGO_URL } from "@/lib/school-assets";
import { normalizeGender } from "@/lib/gender-utils";
import { studentFullNameEn, studentFullNameGu } from "@/lib/student-names";
import type { ParsedResultReleaseToken } from "@/lib/results/release-token";
import { CATEGORIES } from "@/lib/constants";

function subjectNamePair(rawName: string): { en: string; gu: string } {
  const norm = rawName.trim().toLowerCase();
  const match = ANNUAL_RESULT_SUBJECTS.find(
    (s) => s.name.toLowerCase() === norm || s.nameEn.toLowerCase() === norm,
  );
  return {
    en: match?.nameEn || rawName,
    gu: match?.name || rawName,
  };
}

const CATEGORY_LABELS_GU: Record<string, string> = {
  General: "જનરલ (સામાન્ય)",
  OBC: "ઓ.બી.સી. (બક્ષીપંચ)",
  SC: "એસ.સી. (અનુ. જાતિ)",
  ST: "એસ.ટી. (અનુ. જનજાતિ)",
  SEBC: "એસ.ઈ.બી.સી.",
  Other: "અન્ય",
};

export interface ReleaseHeaderInfo {
  valid: true;
  school: {
    id: string;
    name: string;
    nameGu: string;
    code: string;
    udiseCode: string;
    address: string;
  };
  exam: {
    id: string;
    name: string;
    academicYear: string;
    standard: string;
    section: string;
    termKey: string;
    termLabelEn: string;
    termLabelGu: string;
    sem: PragatiExamTermScope;
    isPublished: boolean;
  };
  personalizedTeacher: {
    id: string;
    name: string;
    role: string;
  } | null;
}

export async function loadReleaseHeaderInfo(
  parsed: ParsedResultReleaseToken,
): Promise<ReleaseHeaderInfo | null> {
  const [school, exam, settings] = await Promise.all([
    prisma.school.findFirst({
      where: { id: parsed.schoolId, isActive: true },
      select: {
        id: true,
        name: true,
        code: true,
        udiseCode: true,
        address: true,
        city: true,
        taluka: true,
        district: true,
      },
    }),
    prisma.exam.findFirst({
      where: { id: parsed.examId, schoolId: parsed.schoolId },
      select: {
        id: true,
        name: true,
        academicYear: true,
        standard: true,
        section: true,
        termMeta: true,
        isPublished: true,
      },
    }),
    prisma.schoolSettings.findUnique({
      where: { schoolId: parsed.schoolId },
      select: { schoolName: true },
    }),
  ]);

  if (!school || !exam) return null;

  const schoolCode = (school.code || school.udiseCode || "").trim();
  const packBrand =
    CERTIFICATE_PACK_BRANDS[schoolCode] || CERTIFICATE_PACK_BRANDS["default"];

  const meta = parseExamTermMeta(exam.termMeta);
  const term =
    parsed.termKey && isValidTermKey(parsed.termKey, meta)
      ? getTerm(meta, parsed.termKey)
      : null;

  const semScope: PragatiExamTermScope =
    parsed.sem ||
    (parsed.termKey === "mid1"
      ? "sem1"
      : parsed.termKey === "mid2" || parsed.termKey === "final"
        ? "sem2"
        : "all");

  const termLabelEn = term
    ? term.labelEn
    : semScope === "sem1"
      ? "First Exam (Semester 1)"
      : semScope === "sem2"
        ? "Second Exam (Semester 2)"
        : "Annual / Full Result";
  const termLabelGu = term
    ? term.labelGu
    : semScope === "sem1"
      ? "પ્રથમ પરીક્ષા (પ્રથમ સત્ર)"
      : semScope === "sem2"
        ? "દ્વિતીય પરીક્ષા (દ્વિતીય સત્ર)"
        : "વાર્ષિક / સંપૂર્ણ પરિણામ";

  let personalizedTeacher: ReleaseHeaderInfo["personalizedTeacher"] = null;
  if (parsed.targetUserId) {
    const u = await prisma.user.findFirst({
      where: {
        id: parsed.targetUserId,
        schoolId: parsed.schoolId,
        isActive: true,
        role: { in: ["teacher", "supervisor", "school_admin", "clerk"] },
      },
      select: { id: true, name: true, role: true },
    });
    if (u) personalizedTeacher = u;
  }

  return {
    valid: true,
    school: {
      id: school.id,
      name: settings?.schoolName || school.name || packBrand.nameEnAlt,
      nameGu: packBrand.nameGu !== "શાળા" ? packBrand.nameGu : settings?.schoolName || school.name,
      code: schoolCode,
      udiseCode: school.udiseCode || school.code || "",
      address: [school.address, school.city, school.district].filter(Boolean).join(", "),
    },
    exam: {
      id: exam.id,
      name: exam.name,
      academicYear: exam.academicYear,
      standard: String(exam.standard || "").trim(),
      section: String(exam.section || "").trim(),
      termKey: parsed.termKey || "",
      termLabelEn,
      termLabelGu,
      sem: semScope,
      isPublished: Boolean(term ? term.published : exam.isPublished),
    },
    personalizedTeacher,
  };
}

export async function loadReleaseDashboardData(
  parsed: ParsedResultReleaseToken,
  viewer: { id: string; name: string; role: string },
) {
  const header = await loadReleaseHeaderInfo(parsed);
  if (!header) return null;

  const [payload, rules] = await Promise.all([
    buildExamPrintPayload({
      schoolId: parsed.schoolId,
      examId: parsed.examId,
      classId: parsed.classId || null,
      termKeyParam: parsed.termKey || "",
      semParam: parsed.sem || "",
    }),
    loadSchoolExamRules(parsed.schoolId),
  ]);
  if (!payload) return null;

  const schoolCode = header.school.code;
  const printStandard = String(
    payload.cards[0]?.student.standard || payload.exam.standard || "",
  )
    .trim()
    .replace(/^0+/, "");

  const usePragatiPatrak =
    shouldUsePragatiPatrakResult(schoolCode, header.school.udiseCode, printStandard) &&
    payload.cards.length > 0;

  const isSongadhSecondary =
    !usePragatiPatrak &&
    schoolCode === SONGADH_HS_SCHOOL_CODE &&
    (printStandard === "9" || printStandard === "10");

  const meta = parseExamTermMeta(payload.exam.termMeta);
  const selectedTerm =
    parsed.termKey && isValidTermKey(parsed.termKey, meta)
      ? getTerm(meta, parsed.termKey)
      : null;

  const isHigherSecondaryTerm =
    !usePragatiPatrak &&
    (printStandard === "11" || printStandard === "12") &&
    Boolean(selectedTerm?.role === "component" || schoolCode === SONGADH_HS_SCHOOL_CODE);

  let hsTermPrintData: unknown = null;
  if (isHigherSecondaryTerm && payload.cards.length > 0) {
    const classId =
      parsed.classId ||
      (payload.cards[0]?.student as { classId?: string } | undefined)?.classId ||
      "";
    const termForHs =
      selectedTerm ||
      componentTerms(meta).find((t) => !isComputerTerm(t)) ||
      finalTerm(meta);
    if (classId && termForHs) {
      const sheetConfig = await getClassMarksSheetConfig(
        classId,
        printStandard,
        undefined,
        parsed.schoolId,
      );
      const classStudents = await prisma.student.findMany({
        where: { schoolId: parsed.schoolId, classId, status: { not: "archived" } },
      });
      const examResults = await prisma.examResult.findMany({
        where: { examId: payload.exam.id },
      });
      const rows = buildStudentTermRows(
        termForHs.key,
        meta,
        sheetConfig,
        classStudents,
        examResults,
        payload.exam.subjects,
      );
      const cls = await prisma.schoolClass.findFirst({
        where: { id: classId },
        select: { id: true, name: true, standard: true, section: true, stream: true, academicYear: true },
      });
      if (cls) {
        hsTermPrintData = {
          class: cls,
          exam: { id: payload.exam.id, academicYear: payload.exam.academicYear },
          term: termForHs,
          examRules: rules,
          subjects: sheetConfig.subjects,
          students: rows,
        };
      }
    }
  }

  const semScope = header.exam.sem;
  const packBrand =
    CERTIFICATE_PACK_BRANDS[schoolCode] || CERTIFICATE_PACK_BRANDS["24261004403"];

  type StudentDashboardRow = {
    studentId: string;
    nameEn: string;
    nameGu: string;
    rollNumber: string;
    grNumber: string;
    category: string;
    gender: "boys" | "girls" | "other";
    obtained: number;
    max: number;
    percentage: number | null;
    grade: string;
    rank: number | null;
    status: "pass" | "fail" | "pending";
    statusLabelGu: string;
    statusLabelEn: string;
    absentSubjects: number;
    subjects: Array<{
      code: string;
      nameEn: string;
      nameGu: string;
      maxMarks: number;
      obtained: number | null;
      grade: string;
      passed: boolean | null;
      isAbsent: boolean;
    }>;
    cardData: Record<string, unknown>;
  };

  const subjectAcc = new Map<
    string,
    {
      code: string;
      nameEn: string;
      nameGu: string;
      maxMarks: number;
      appeared: number;
      passed: number;
      failed: number;
      sumMarks: number;
      highest: number | null;
    }
  >();

  const gradeBuckets = new Map<string, number>();
  const categoryBuckets: Record<
    string,
    { category: string; labelGu: string; total: number; passed: number; failed: number; pending: number }
  > = {};
  for (const cat of [...CATEGORIES, "Other"]) {
    categoryBuckets[cat] = {
      category: cat,
      labelGu: CATEGORY_LABELS_GU[cat] || cat,
      total: 0,
      passed: 0,
      failed: 0,
      pending: 0,
    };
  }

  let passedCount = 0;
  let failedCount = 0;
  let pendingCount = 0;
  let absentStudentsCount = 0;
  const genderBuckets = {
    boys: { total: 0, passed: 0, failed: 0, pending: 0 },
    girls: { total: 0, passed: 0, failed: 0, pending: 0 },
    other: { total: 0, passed: 0, failed: 0, pending: 0 },
  };

  const rawRows: StudentDashboardRow[] = payload.cards.map((card) => {
    const st = card.student as typeof card.student & {
      gender?: string | null;
      category?: string | null;
      dateOfBirth?: string | null;
      childUid?: string | null;
    };

    let obtained = 0;
    let max = 0;
    let percentage: number | null = null;
    let grade = "";
    let status: "pass" | "fail" | "pending" = "pending";
    let rowSubjects: StudentDashboardRow["subjects"] = [];

    if (usePragatiPatrak) {
      const inputs = card.subjects.map((s) => {
        const extra = s as typeof s & {
          first?: number | null;
          second?: number | null;
          theory1?: number | null;
          theory2?: number | null;
          internal1?: number | null;
          internal2?: number | null;
          absent1?: boolean;
          absent2?: boolean;
          letterGrade?: string | null;
        };
        const first =
          combineTheoryInternal(extra.theory1, extra.internal1) ?? extra.first ?? null;
        const second =
          combineTheoryInternal(extra.theory2, extra.internal2) ?? extra.second ?? null;
        return {
          name: s.name,
          code: (s as { code?: string | null }).code ?? null,
          maxMarks: s.maxMarks,
          first,
          second,
          absent1: Boolean(extra.absent1),
          absent2: Boolean(extra.absent2),
          obtained: s.finalMarks ?? s.marksObtained,
          letterGrade: extra.letterGrade ?? null,
        };
      });

      const pRows = buildPragatiSubjectRows(inputs, {
        schoolCode,
        standard: st.standard,
        examTerm: semScope,
      });
      const colKey =
        semScope === "sem1" ? "sem1" : semScope === "sem2" ? "sem2" : "annual";
      const tot = pragatiSessionTotals(pRows, colKey, schoolCode, st.standard);
      const fallbackSem1 = pragatiSessionTotals(pRows, "sem1", schoolCode, st.standard);
      const activeTot =
        tot.percentage != null ? tot : semScope === "all" ? fallbackSem1 : tot;

      obtained = activeTot.obtained;
      max = activeTot.max;
      percentage = activeTot.percentage;
      grade = activeTot.grade;
      const lbl = activeTot.result;
      status = lbl === "પાસ" ? "pass" : lbl === "નાપાસ" ? "fail" : "pending";

      rowSubjects = pRows
        .filter((r) => {
          const m =
            colKey === "sem1" ? r.sem1Max : colKey === "sem2" ? r.sem2Max : r.annualMax;
          return m != null && m > 0;
        })
        .map((r) => {
          const m =
            (colKey === "sem1" ? r.sem1Max : colKey === "sem2" ? r.sem2Max : r.annualMax) || 100;
          const got =
            colKey === "sem1"
              ? r.sem1Obtained
              : colKey === "sem2"
                ? r.sem2Obtained
                : r.annualObtained;
          const g =
            colKey === "sem1"
              ? r.sem1Grade
              : colKey === "sem2"
                ? r.sem2Grade
                : r.annualGrade;
          const isAb =
            colKey === "sem1"
              ? r.sem1Absent
              : colKey === "sem2"
                ? r.sem2Absent
                : r.sem1Absent || r.sem2Absent;
          const pair = subjectNamePair(r.name);
          const passPct = isUpperPrimary404Standard(schoolCode, st.standard)
            ? UPPER_PRIMARY_404_PASS_OUT_OF_100
            : 35;
          const subPass =
            got != null ? !isAb && (got / m) * 100 + 1e-9 >= passPct : null;
          return {
            code: r.key.toUpperCase(),
            nameEn: pair.en,
            nameGu: pair.gu,
            maxMarks: m,
            obtained: got,
            grade: g,
            passed: subPass,
            isAbsent: isAb,
          };
        });
    } else {
      const numericSubs = card.subjects.filter((s) => Number(s.maxMarks) > 0);
      max = numericSubs.reduce((sum, s) => sum + Number(s.maxMarks || 0), 0);
      obtained = card.totals?.totalFinal ?? card.reportCard?.totalMarks ?? 0;
      percentage =
        card.totals?.percentage ??
        (card.reportCard?.percentage != null ? Number(card.reportCard.percentage) : null);
      grade =
        (card.totals && "grade" in card.totals ? String(card.totals.grade || "") : "") ||
        card.reportCard?.grade ||
        "";
      const resText = String(card.reportCard?.result || "").trim();
      const hasAnyMark = card.hasMarks;
      if (!hasAnyMark || percentage == null) {
        status = "pending";
      } else if (/નાપાસ|fail/i.test(resText)) {
        status = "fail";
      } else {
        status = "pass";
      }

      rowSubjects = numericSubs.map((s) => {
        const pair = subjectNamePair(s.name);
        const sMax = Number(s.maxMarks || 100);
        const got = s.finalMarks ?? s.marksObtained;
        const passThresh =
          s.passMarks != null && Number(s.passMarks) > 0
            ? Number(s.passMarks)
            : requiredMarksForTotal(sMax, rules);
        const subPass =
          got != null ? !s.isAbsent && Number(got) >= passThresh : null;
        return {
          code: s.name.slice(0, 6).toUpperCase(),
          nameEn: pair.en,
          nameGu: pair.gu,
          maxMarks: sMax,
          obtained: got,
          grade: String((s as { letterGrade?: string | null; grade?: string | null }).letterGrade || s.grade || ""),
          passed: subPass,
          isAbsent: Boolean(s.isAbsent),
        };
      });
    }

    for (const rs of rowSubjects) {
      const acc = subjectAcc.get(rs.nameGu) || {
        code: rs.code,
        nameEn: rs.nameEn,
        nameGu: rs.nameGu,
        maxMarks: rs.maxMarks,
        appeared: 0,
        passed: 0,
        failed: 0,
        sumMarks: 0,
        highest: null,
      };
      if (rs.obtained != null || rs.isAbsent) {
        acc.appeared += 1;
        const val = rs.isAbsent ? 0 : Number(rs.obtained || 0);
        acc.sumMarks += val;
        if (acc.highest == null || val > acc.highest) acc.highest = val;
        if (rs.passed) acc.passed += 1;
        else acc.failed += 1;
      }
      subjectAcc.set(rs.nameGu, acc);
    }

    const absentSubjects = rowSubjects.filter((s) => s.isAbsent).length;
    if (absentSubjects > 0) absentStudentsCount += 1;

    if (status === "pass") passedCount += 1;
    else if (status === "fail") failedCount += 1;
    else pendingCount += 1;

    if (grade && status !== "pending") {
      gradeBuckets.set(grade, (gradeBuckets.get(grade) || 0) + 1);
    }

    const cat = normalizeResultCategory(st.category);
    const cb = categoryBuckets[cat] || categoryBuckets.Other;
    cb.total += 1;
    if (status === "pass") cb.passed += 1;
    else if (status === "fail") cb.failed += 1;
    else cb.pending += 1;

    const gNorm = normalizeGender(st.gender);
    const genderKey: "boys" | "girls" | "other" =
      gNorm === "Male" ? "boys" : gNorm === "Female" ? "girls" : "other";
    const gb = genderBuckets[genderKey];
    gb.total += 1;
    if (status === "pass") gb.passed += 1;
    else if (status === "fail") gb.failed += 1;
    else gb.pending += 1;

    const pragatiBrand = usePragatiPatrak
      ? {
          nameGu: packBrand.nameGu,
          sectionGu:
            schoolCode === "24261004404"
              ? "પ્રાથમિક અને ઉચ્ચ પ્રાથમિક વિભાગ - સોનગઢ"
              : "પ્રાથમિક વિભાગ - સોનગઢ",
          diseCode: packBrand.diseCode || schoolCode,
          logoPath: SCHOOL_LOGO_URL,
        }
      : undefined;

    return {
      studentId: st.id,
      nameEn: studentFullNameEn(st),
      nameGu: studentFullNameGu(st),
      rollNumber: st.rollNumber || "",
      grNumber: st.grNumber || "",
      category: cat,
      gender: genderKey,
      obtained,
      max,
      percentage: percentage != null ? Math.round(percentage * 100) / 100 : null,
      grade,
      rank: card.reportCard?.rank ?? null,
      status,
      statusLabelGu: status === "pass" ? "પાસ" : status === "fail" ? "નાપાસ" : "બાકી",
      statusLabelEn: status === "pass" ? "Pass" : status === "fail" ? "Fail" : "Pending",
      absentSubjects,
      subjects: rowSubjects,
      cardData: {
        ...card,
        exam: payload.exam,
        schoolCode,
        examTerm: semScope,
        brand: pragatiBrand,
      },
    };
  });

  for (const r of rawRows) {
    if (r.status !== "pass") r.rank = null;
  }

  // Rank sirf PASS students ko — fail student ko rank nahi aur counting me bhi nahi
  // (builder se aaya rank fail ke liye pehle se null hota hai; yahan bhi wahi rule)
  const needRank = rawRows.some((r) => r.status === "pass" && r.rank == null);
  if (needRank) {
    const rankSorted = [...rawRows]
      .filter((r) => r.status === "pass" && r.percentage != null)
      .sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0) || b.obtained - a.obtained);
    const rankById = new Map<string, number>();
    let curRank = 1;
    rankSorted.forEach((r, idx) => {
      // Same total (obtained) = same rank; next rank skips (14, 14 → next 16)
      if (idx > 0 && r.obtained !== rankSorted[idx - 1]!.obtained) {
        curRank = idx + 1;
      }
      rankById.set(r.studentId, curRank);
    });
    for (const r of rawRows) {
      if (r.rank == null) r.rank = rankById.get(r.studentId) ?? null;
    }
  }

  const totalStudents = rawRows.length;
  const decided = passedCount + failedCount;
  const passPercent = decided > 0 ? Math.round((passedCount / decided) * 1000) / 10 : 0;
  const failPercent = decided > 0 ? Math.round((failedCount / decided) * 1000) / 10 : 0;

  const pctList = rawRows
    .filter((r) => r.status !== "pending" && r.percentage != null)
    .map((r) => r.percentage!);
  const avgPercent = pctList.length
    ? Math.round((pctList.reduce((s, v) => s + v, 0) / pctList.length) * 100) / 100
    : 0;
  const highestPercent = pctList.length ? Math.max(...pctList) : 0;

  const toppers = [...rawRows]
    .filter((r) => r.status !== "pending" && r.percentage != null)
    .sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0) || b.obtained - a.obtained)
    .slice(0, 3);

  const byCategory = Object.values(categoryBuckets)
    .filter((c) => c.total > 0)
    .map((c) => {
      const dec = c.passed + c.failed;
      return {
        ...c,
        passPercent: dec > 0 ? Math.round((c.passed / dec) * 1000) / 10 : 0,
      };
    });

  const gradeDistribution = Array.from(gradeBuckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([grade, count]) => ({
      grade,
      count,
      percent: decided > 0 ? Math.round((count / decided) * 1000) / 10 : 0,
    }));

  const subjectStats = Array.from(subjectAcc.values()).map((s) => ({
    ...s,
    passPercent: s.appeared > 0 ? Math.round((s.passed / s.appeared) * 1000) / 10 : 0,
    avgMarks: s.appeared > 0 ? Math.round((s.sumMarks / s.appeared) * 10) / 10 : 0,
  }));

  const boysDec = genderBuckets.boys.passed + genderBuckets.boys.failed;
  const girlsDec = genderBuckets.girls.passed + genderBuckets.girls.failed;

  return {
    header,
    viewer,
    renderMeta: {
      schoolCode,
      usePragatiPatrak,
      isSongadhSecondary,
      isHigherSecondaryTerm,
      hsTermPrintData,
    },
    summary: {
      totalStudents,
      passed: passedCount,
      failed: failedCount,
      pending: pendingCount,
      absentStudents: absentStudentsCount,
      passPercent,
      failPercent,
      avgPercent,
      highestPercent,
      topper: toppers[0]
        ? {
            studentId: toppers[0].studentId,
            nameEn: toppers[0].nameEn,
            nameGu: toppers[0].nameGu,
            percentage: toppers[0].percentage,
            obtained: toppers[0].obtained,
            max: toppers[0].max,
          }
        : null,
      boys: {
        ...genderBuckets.boys,
        passPercent:
          boysDec > 0 ? Math.round((genderBuckets.boys.passed / boysDec) * 1000) / 10 : 0,
      },
      girls: {
        ...genderBuckets.girls,
        passPercent:
          girlsDec > 0 ? Math.round((genderBuckets.girls.passed / girlsDec) * 1000) / 10 : 0,
      },
    },
    toppers: toppers.map((t) => ({
      studentId: t.studentId,
      rank: t.rank,
      nameEn: t.nameEn,
      nameGu: t.nameGu,
      rollNumber: t.rollNumber,
      obtained: t.obtained,
      max: t.max,
      percentage: t.percentage,
      grade: t.grade,
      status: t.status,
    })),
    byCategory,
    gradeDistribution,
    subjectStats,
    students: rawRows,
  };
}
