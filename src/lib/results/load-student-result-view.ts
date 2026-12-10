import "server-only";

import { prisma } from "@/lib/db";
import { buildExamPrintPayload } from "@/lib/results/print-builder";
import { loadSchoolExamRules } from "@/lib/results/exam-stats";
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
import {
  shouldUsePragatiPatrakResult,
  type PragatiExamTermScope,
} from "@/lib/results/pragati-patrak";
import { CERTIFICATE_PACK_BRANDS } from "@/lib/certificates/school-brand";
import { SCHOOL_LOGO_URL } from "@/lib/school-assets";
import { studentFullNameEn, studentFullNameGu } from "@/lib/student-names";
import type { ParsedStudentResultToken } from "@/lib/results/student-result-token";
import type { HigherSecondaryTermPrintData } from "@/components/results/higher-secondary-mid-result-card";

export interface StudentPublicResultViewData {
  renderKind: "pragati" | "songadh_secondary" | "hs_term" | "annual";
  school: {
    nameEn: string;
    nameGu: string;
    code: string;
    udiseCode: string;
  };
  student: {
    id: string;
    nameEn: string;
    nameGu: string;
    rollNumber: string;
    grNumber: string;
    standard: string;
    section: string;
  };
  exam: {
    id: string;
    name: string;
    academicYear: string;
    termLabelEn: string;
    termLabelGu: string;
  };
  cardData: Record<string, unknown>;
  hsTermPrintData: HigherSecondaryTermPrintData | null;
}

export async function loadStudentResultViewByToken(
  parsed: ParsedStudentResultToken,
): Promise<StudentPublicResultViewData | null> {
  const [school, student, exam, publishedReportCard] = await Promise.all([
    prisma.school.findFirst({
      where: { id: parsed.schoolId, isActive: true },
      select: {
        id: true,
        name: true,
        code: true,
        udiseCode: true,
      },
    }),
    prisma.student.findFirst({
      where: {
        id: parsed.studentId,
        schoolId: parsed.schoolId,
        status: { not: "archived" },
      },
    }),
    prisma.exam.findFirst({
      where: { id: parsed.examId, schoolId: parsed.schoolId },
    }),
    prisma.reportCard.findFirst({
      where: {
        examId: parsed.examId,
        studentId: parsed.studentId,
        isPublished: true,
      },
      select: { id: true },
    }),
  ]);

  if (!school || !student || !exam) return null;

  const meta = parseExamTermMeta(exam.termMeta);
  const selectedTerm =
    parsed.termKey && isValidTermKey(parsed.termKey, meta)
      ? getTerm(meta, parsed.termKey)
      : null;

  // Never expose unpublished draft results via student links
  const isPublished =
    Boolean(exam.isPublished) ||
    Boolean(selectedTerm?.published) ||
    Boolean(publishedReportCard);
  if (!isPublished) return null;

  const schoolCode = (school.code || school.udiseCode || "").trim();
  const packBrand =
    CERTIFICATE_PACK_BRANDS[schoolCode] || CERTIFICATE_PACK_BRANDS["default"];

  const payload = await buildExamPrintPayload({
    schoolId: parsed.schoolId,
    examId: parsed.examId,
    filterStudentId: parsed.studentId,
    classId: student.classId || null,
    termKeyParam: parsed.termKey || "",
    semParam: parsed.sem || "",
  });

  const card = payload?.cards?.[0];
  if (!payload || !card) return null;

  const printStandard = String(
    card.student.standard || payload.exam.standard || student.standard || "",
  )
    .trim()
    .replace(/^0+/, "");

  const usePragatiPatrak = shouldUsePragatiPatrakResult(
    schoolCode,
    school.udiseCode,
    printStandard,
  );

  const isSongadhSecondary =
    !usePragatiPatrak &&
    schoolCode === SONGADH_HS_SCHOOL_CODE &&
    (printStandard === "9" || printStandard === "10");

  const isHigherSecondaryTerm =
    !usePragatiPatrak &&
    (printStandard === "11" || printStandard === "12") &&
    Boolean(selectedTerm?.role === "component" || schoolCode === SONGADH_HS_SCHOOL_CODE);

  const hasLoadedSem1 = card.subjects.some((s) => {
    const sub = s as {
      first?: number | null;
      theory1?: number | null;
      internal1?: number | null;
      absent1?: boolean;
    };
    return Boolean(
      sub.first != null ||
        sub.theory1 != null ||
        sub.internal1 != null ||
        sub.absent1,
    );
  });
  const hasLoadedSem2 = card.subjects.some((s) => {
    const sub = s as {
      second?: number | null;
      theory2?: number | null;
      internal2?: number | null;
      absent2?: boolean;
    };
    return Boolean(
      sub.second != null ||
        sub.theory2 != null ||
        sub.internal2 != null ||
        sub.absent2,
    );
  });

  const pragatiDefaultSem1 =
    schoolCode === "24261004403" || schoolCode === "24261004404";
  const semScope: PragatiExamTermScope =
    parsed.sem ||
    (parsed.termKey === "mid1"
      ? "sem1"
      : parsed.termKey === "mid2" || parsed.termKey === "final"
        ? "sem2"
        : pragatiDefaultSem1
          ? "sem1"
          : hasLoadedSem2
            ? "all"
            : hasLoadedSem1
              ? "sem1"
              : "all");

  let hsTermPrintData: HigherSecondaryTermPrintData | null = null;
  if (isHigherSecondaryTerm) {
    const classId =
      student.classId ||
      (card.student as { classId?: string | null } | undefined)?.classId ||
      "";
    const termForHs =
      selectedTerm ||
      componentTerms(meta).find((t) => !isComputerTerm(t)) ||
      finalTerm(meta);
    if (classId && termForHs) {
      const [sheetConfig, examResults, examSubjects, cls, rules] =
        await Promise.all([
          getClassMarksSheetConfig(
            classId,
            printStandard,
            undefined,
            parsed.schoolId,
          ),
          prisma.examResult.findMany({
            where: { examId: exam.id, studentId: student.id },
          }),
          prisma.examSubject.findMany({
            where: { examId: exam.id },
            orderBy: { sortOrder: "asc" },
          }),
          prisma.schoolClass.findFirst({
            where: { id: classId },
            select: {
              id: true,
              name: true,
              standard: true,
              section: true,
              stream: true,
              academicYear: true,
            },
          }),
          loadSchoolExamRules(parsed.schoolId),
        ]);
      const rows = buildStudentTermRows(
        termForHs.key,
        meta,
        sheetConfig,
        [student],
        examResults,
        examSubjects,
      );
      if (cls) {
        hsTermPrintData = {
          class: cls,
          term: termForHs,
          students: rows.map((row) => ({
            ...row,
            verifyToken: card.verifyToken ?? null,
            examSeatNumber: card.student.examSeatNumber ?? null,
          })),
        };
        void rules;
      }
    }
  }

  const pragatiBrand = usePragatiPatrak
    ? {
        nameGu:
          (CERTIFICATE_PACK_BRANDS[schoolCode] || CERTIFICATE_PACK_BRANDS["24261004403"])
            .nameGu,
        sectionGu:
          schoolCode === "24261004404"
            ? "પ્રાથમિક અને ઉચ્ચ પ્રાથમિક વિભાગ - સોનગઢ"
            : "પ્રાથમિક વિભાગ - સોનગઢ",
        diseCode:
          (CERTIFICATE_PACK_BRANDS[schoolCode] || CERTIFICATE_PACK_BRANDS["24261004403"])
            .diseCode || schoolCode,
        logoPath: SCHOOL_LOGO_URL,
      }
    : undefined;

  const termLabelEn = selectedTerm
    ? selectedTerm.labelEn
    : semScope === "sem1"
      ? "First Semester"
      : semScope === "sem2"
        ? "Second Semester"
        : "Annual Result";
  const termLabelGu = selectedTerm
    ? selectedTerm.labelGu
    : semScope === "sem1"
      ? "પ્રથમ સત્ર"
      : semScope === "sem2"
        ? "દ્વિતીય સત્ર"
        : "વાર્ષિક પરિણામ";

  const renderKind: StudentPublicResultViewData["renderKind"] = usePragatiPatrak
    ? "pragati"
    : isSongadhSecondary
      ? "songadh_secondary"
      : isHigherSecondaryTerm && hsTermPrintData
        ? "hs_term"
        : "annual";

  return {
    renderKind,
    school: {
      nameEn: school.name || packBrand.nameEnAlt,
      nameGu:
        packBrand.nameGu && packBrand.nameGu !== "શાળા"
          ? packBrand.nameGu
          : school.name || packBrand.nameEnAlt,
      code: schoolCode,
      udiseCode: school.udiseCode || school.code || "",
    },
    student: {
      id: student.id,
      nameEn: studentFullNameEn(student),
      nameGu: studentFullNameGu(student),
      rollNumber: student.rollNumber || "",
      grNumber: student.grNumber || "",
      standard: String(student.standard || payload.exam.standard || ""),
      section: String(student.section || payload.exam.section || ""),
    },
    exam: {
      id: exam.id,
      name: payload.exam.name,
      academicYear: payload.exam.academicYear,
      termLabelEn,
      termLabelGu,
    },
    cardData: {
      ...card,
      exam: payload.exam,
      schoolCode,
      examTerm: semScope,
      brand: pragatiBrand,
    },
    hsTermPrintData,
  };
}
