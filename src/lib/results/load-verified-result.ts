import { prisma } from "@/lib/db";
import { getClassMarksSheetConfig } from "@/lib/class-subjects";
import { buildExamPrintPayload } from "@/lib/results/print-builder";
import { loadSchoolExamRules } from "@/lib/results/exam-stats";
import { summarizeTermMarks } from "@/lib/results/exam-rules";
import {
  buildPragatiSubjectRows,
  combineTheoryInternal,
  examSubjectDisplayRank,
  isUpperPrimary404Standard,
  pragatiSessionTotals,
  summarizeUpperPrimary404Term,
  upperPrimary404SessionForTerm,
  upperPrimary404SessionLabels,
} from "@/lib/results/pragati-patrak";
import {
  buildStudentTermRows,
  componentTerms,
  finalTerm,
  getTerm,
  isComputerTerm,
  isValidTermKey,
  parseExamTermMeta,
  resolveTermAttendanceForStudent,
} from "@/lib/results/exam-terms";
import {
  parseResultVerifyToken,
  resultVerificationCode,
} from "@/lib/results/verify-token";
import { studentFullNameEn, studentFullNameGu } from "@/lib/student-names";
import { ANNUAL_RESULT_SUBJECTS } from "@/lib/results/config";
import {
  CERTIFICATE_PACK_BRANDS,
  resolveCertificateBrand,
} from "@/lib/certificates/school-brand";

export interface VerifiedSubjectRow {
  nameEn: string;
  nameGu: string;
  maxMarks: number;
  obtained: number | null;
  first?: number | null;
  second?: number | null;
  achievement?: number;
  grace?: number;
  finalMarks: number | null;
  grade?: string | null;
  isAbsent?: boolean;
}

export interface VerifiedResultData {
  verificationCode: string;
  verifiedAtIso: string;
  mode: "annual" | "term";
  school: {
    nameEn: string;
    nameGu: string;
    code: string;
    udiseCode: string;
    address: string;
    phone: string;
  };
  exam: {
    name: string;
    academicYear: string;
    standard: string;
    section: string;
    termLabelEn?: string;
    termLabelGu?: string;
    isPublished: boolean;
  };
  student: {
    nameEn: string;
    nameGu: string;
    grNumber: string;
    rollNumber: string;
    standard: string;
    section: string;
    dateOfBirth: string;
    childUid: string;
    seatNumber?: string;
  };
  summary: {
    obtained: number | null;
    max: number | null;
    percentage: number | null;
    grade: string | null;
    rank: number | null;
    resultText: string | null;
    result?: "pass" | "fail" | "pending";
    passNumber: string | null;
    attendancePresent: number | null;
    attendanceTotal: number | null;
    achievementTotal?: number;
    graceTotal?: number;
  };
  subjects: VerifiedSubjectRow[];
}

function subjectGuName(rawName: string): string {
  const norm = rawName.trim().toLowerCase();
  const match = ANNUAL_RESULT_SUBJECTS.find(
    (s) => s.name.toLowerCase() === norm || s.nameEn.toLowerCase() === norm,
  );
  return match?.name || rawName;
}

function resolveSchoolDisplay(
  school: {
    name: string;
    code: string;
    udiseCode: string | null;
    address: string | null;
    city: string | null;
    taluka: string | null;
    district: string | null;
    pincode: string | null;
    phone: string | null;
  },
  packFormat?: string | null,
) {
  const packId =
    packFormat && packFormat !== "default"
      ? packFormat
      : school.code === "24261004403" ||
          school.code === "24261004404" ||
          school.code === "24261004405"
        ? school.code
        : school.udiseCode === "24261004403" ||
            school.udiseCode === "24261004404" ||
            school.udiseCode === "24261004405"
          ? school.udiseCode
          : "default";

  const packBrand =
    CERTIFICATE_PACK_BRANDS[packId] ||
    resolveCertificateBrand(packId, {
      name: school.name,
      code: school.code,
      udiseCode: school.udiseCode,
      address: school.address,
      city: school.city,
      taluka: school.taluka,
      district: school.district,
      pincode: school.pincode,
      phone: school.phone,
    });

  const merged = resolveCertificateBrand(packId, {
    name: school.name,
    code: school.code,
    udiseCode: school.udiseCode,
    address: school.address,
    city: school.city,
    taluka: school.taluka,
    district: school.district,
    pincode: school.pincode,
    phone: school.phone,
  });

  const addressParts = [
    school.address || merged.address,
    school.city,
    school.taluka ? `Ta. ${school.taluka}` : "",
    school.district ? `Dist. ${school.district}` : "",
  ].filter(Boolean);

  return {
    nameEn: school.name || merged.nameEnAlt || packBrand.nameEnAlt,
    nameGu:
      merged.nameGu && merged.nameGu !== "શાળા"
        ? merged.nameGu
        : school.name || merged.nameEnAlt,
    code: school.code || school.udiseCode || "",
    udiseCode: school.udiseCode || school.code || "",
    address: addressParts.join(", "),
    phone: school.phone || merged.phone || "",
  };
}

export async function loadVerifiedResultByToken(
  token: string,
): Promise<VerifiedResultData | null> {
  const parsed = await parseResultVerifyToken(token);
  if (!parsed) return null;

  const { schoolId, examId, studentId, termKey } = parsed;

  const [school, student, exam, sub] = await Promise.all([
    prisma.school.findFirst({
      where: { id: schoolId, isActive: true },
      select: {
        id: true,
        name: true,
        code: true,
        udiseCode: true,
        address: true,
        city: true,
        taluka: true,
        district: true,
        pincode: true,
        phone: true,
      },
    }),
    prisma.student.findFirst({
      where: { id: studentId, schoolId, status: { not: "archived" } },
      include: { schoolClass: true },
    }),
    prisma.exam.findFirst({
      where: { id: examId, schoolId },
      include: { subjects: { orderBy: { sortOrder: "asc" } } },
    }),
    prisma.schoolSubscription.findUnique({
      where: { schoolId },
      select: { moduleFormats: true },
    }),
  ]);

  if (!school || !student || !exam) return null;

  const moduleFormats =
    sub?.moduleFormats && typeof sub.moduleFormats === "object"
      ? (sub.moduleFormats as Record<string, string>)
      : {};
  const schoolInfo = resolveSchoolDisplay(
    school,
    moduleFormats.certificates || moduleFormats.results || null,
  );

  const verificationCode = resultVerificationCode(token);
  const verifiedAtIso = new Date().toISOString();

  // Check if this QR points to a specific Term / Component exam (e.g., Std 11-12 mid-term or Sem 1 / Sem 2)
  const meta = parseExamTermMeta(exam.termMeta);
  const nonComputerComps = componentTerms(meta).filter((t) => !isComputerTerm(t));
  const resolvedTermKey =
    termKey === "sem1"
      ? nonComputerComps[0]?.key || termKey
      : termKey === "sem2"
        ? (nonComputerComps[1] &&
          ((nonComputerComps[1].maxMarks || 0) > 0 ||
            (nonComputerComps[1].internalMax || 0) > 0)
            ? nonComputerComps[1].key
            : finalTerm(meta)?.key) || termKey
        : termKey;

  if (resolvedTermKey && isValidTermKey(resolvedTermKey, meta)) {
    const term = getTerm(meta, resolvedTermKey);
    if (term) {
      const targetClass = student.schoolClass || (await prisma.schoolClass.findFirst({
        where: {
          schoolId,
          standard: exam.standard || student.standard || undefined,
          section: exam.section || student.section || undefined,
          academicYear: exam.academicYear,
        },
      }));
      const classIdForConfig = targetClass?.id || student.classId || "";
      const sheetConfig = await getClassMarksSheetConfig(
        classIdForConfig,
        targetClass?.standard || exam.standard || student.standard || undefined,
        targetClass?.stream ?? undefined,
        schoolId,
      );
      const classStudents = classIdForConfig
        ? await prisma.student.findMany({
            where: { schoolId, classId: classIdForConfig, status: { not: "archived" } },
          })
        : [student];
      if (!classStudents.some((s) => s.id === student.id)) {
        classStudents.push(student);
      }
      const results = await prisma.examResult.findMany({
        where: { examId: exam.id },
      });
      const examRules = await loadSchoolExamRules(schoolId);
      const termRows = buildStudentTermRows(
        term.key,
        meta,
        sheetConfig,
        classStudents,
        results,
        exam.subjects,
      );
      const seatAssignment = await prisma.examSeatAssignment.findFirst({
        where: {
          schoolId,
          studentId: student.id,
          examId: exam.id,
          termKey: term.key,
        },
        select: { seatNumber: true },
      });

      const schoolCode = school.code || school.udiseCode;
      const standard = String(
        targetClass?.standard || exam.standard || student.standard || "",
      );
      const isUpper404 = isUpperPrimary404Standard(schoolCode, standard);
      const session = upperPrimary404SessionForTerm(term);
      const combinedMark = (sm: (typeof termRows)[number]["subjectMarks"][number]) =>
        sm.isAbsent
          ? 0
          : sm.termValue == null && sm.internalValue == null
            ? null
            : Number(sm.termValue || 0) + Number(sm.internalValue || 0);
      const combinedMax = (sm: (typeof termRows)[number]["subjectMarks"][number]) =>
        sm.subjectType === "grade"
          ? 0
          : Math.max(0, Number(sm.paperMax) || 0) + Math.max(0, Number(sm.internalMax) || 0);

      const summarizeStudent = (row: (typeof termRows)[number]) => {
        const upper = summarizeUpperPrimary404Term({
          schoolCode,
          standard,
          session,
          subjects: row.subjectMarks.map((sm) => ({
            code: sm.subjectCode,
            name: sm.subjectName,
            maxMarks: combinedMax(sm),
            marks: combinedMark(sm),
            isAbsent: sm.isAbsent,
          })),
        });
        if (upper) {
          return {
            obtained: upper.obtained,
            max: upper.max,
            percent: upper.percent,
            grade: upper.grade,
            result: upper.result,
          };
        }
        return summarizeTermMarks(row.subjectMarks, examRules, term.passMarks);
      };

      const rankedList = termRows
        .map((row) => ({
          id: row.studentId,
          sum: summarizeStudent(row),
        }))
        // Rank sirf har-subject-pass students ko — fail counting me bhi nahi
        .filter((x) => x.sum.result === "pass")
        .sort((a, b) => b.sum.obtained - a.sum.obtained);

      const rankMap = new Map<string, number>();
      rankedList.forEach((item, idx) => {
        const prev = rankedList[idx - 1];
        rankMap.set(
          item.id,
          prev && prev.sum.obtained === item.sum.obtained
            ? rankMap.get(prev.id) || idx + 1
            : idx + 1,
        );
      });

      const studentRow = termRows.find((r) => r.studentId === student.id);
      if (studentRow) {
        const summary = summarizeStudent(studentRow);
        const subjects: VerifiedSubjectRow[] = isUpper404
          ? buildPragatiSubjectRows(
              studentRow.subjectMarks
                .filter((sm) => sm.subjectType === "numeric")
                .map((sm, idx) => ({ sm, idx }))
                .sort(
                  (a, b) =>
                    examSubjectDisplayRank({
                      code: a.sm.subjectCode,
                      name: a.sm.subjectName,
                      sortOrder: a.idx,
                    }) -
                    examSubjectDisplayRank({
                      code: b.sm.subjectCode,
                      name: b.sm.subjectName,
                      sortOrder: b.idx,
                    }),
                )
                .map(({ sm }) => {
                  const totalGot = combinedMark(sm);
                  return {
                    name: sm.subjectName,
                    code: sm.subjectCode,
                    maxMarks: combinedMax(sm) || 100,
                    first: session === "sem1" ? totalGot : null,
                    second: session === "sem2" ? totalGot : null,
                    absent1: session === "sem1" && Boolean(sm.isAbsent),
                    absent2: session === "sem2" && Boolean(sm.isAbsent),
                  };
                }),
              { schoolCode, standard, examTerm: session },
            )
              .flatMap((r) => {
                const max = session === "sem1" ? r.sem1Max : r.sem2Max;
                const got = session === "sem1" ? r.sem1Obtained : r.sem2Obtained;
                const abs = session === "sem1" ? r.sem1Absent : r.sem2Absent;
                const grd = session === "sem1" ? r.sem1Grade : r.sem2Grade;
                if (max == null || (got == null && !abs)) return [];
                return [
                  {
                    nameEn: r.name,
                    nameGu: subjectGuName(r.name),
                    maxMarks: Number(max || 0),
                    obtained: got,
                    finalMarks: got,
                    grade: grd || null,
                    isAbsent: abs,
                  },
                ];
              })
          : studentRow.subjectMarks
              .filter((sm) => sm.subjectType === "numeric")
              .map((sm) => {
                const max = combinedMax(sm);
                const totalGot = combinedMark(sm);
                return {
                  nameEn: sm.subjectName,
                  nameGu: subjectGuName(sm.subjectName),
                  maxMarks: max,
                  obtained: totalGot,
                  finalMarks: totalGot,
                  grade: null,
                  isAbsent: Boolean(sm.isAbsent),
                };
              });

        const resultLabel =
          summary.result === "pass"
            ? "પાસ (PASS)"
            : summary.result === "fail"
              ? "નાપાસ (FAIL)"
              : "અપૂર્ણ (PENDING)";

        const termAttendance = resolveTermAttendanceForStudent(meta, student.id);
        const scopedAttendance =
          termAttendance.byTerm[term.key] ||
          (term.role === "final" ? termAttendance.sem2 : termAttendance.sem1);

        const labels404 = isUpper404
          ? upperPrimary404SessionLabels(
              session,
              standard,
              exam.academicYear,
              exam.name,
            )
          : null;

        return {
          verificationCode,
          verifiedAtIso,
          mode: "term",
          school: schoolInfo,
          exam: {
            name: labels404?.examName || exam.name,
            academicYear: exam.academicYear,
            standard: String(targetClass?.standard || exam.standard || student.standard || ""),
            section: String(targetClass?.section || exam.section || student.section || ""),
            termLabelEn: labels404?.termLabelEn || term.labelEn,
            termLabelGu: labels404?.termLabelGu || term.labelGu,
            isPublished: Boolean(term.published || exam.isPublished),
          },
          student: {
            nameEn: studentFullNameEn(student),
            nameGu: studentFullNameGu(student),
            grNumber: student.grNumber || "",
            rollNumber: student.rollNumber || "",
            standard: String(student.standard || targetClass?.standard || exam.standard || ""),
            section: String(student.section || targetClass?.section || exam.section || ""),
            dateOfBirth: student.dateOfBirth || "",
            childUid: student.childUid || "",
            seatNumber: seatAssignment?.seatNumber || "",
          },
          summary: {
            obtained: summary.obtained,
            max: summary.max,
            percentage: summary.percent,
            grade: summary.grade || null,
            rank: summary.result === "pass" ? (rankMap.get(student.id) ?? null) : null,
            result: summary.result,
            resultText: resultLabel,
            passNumber: null,
            attendancePresent: scopedAttendance.present ?? null,
            attendanceTotal: scopedAttendance.total ?? null,
          },
          subjects,
        };
      }
    }
  }

  // Standard / Annual / Pragati Patrak verification via shared print builder
  const payload = await buildExamPrintPayload({
    schoolId,
    examId: exam.id,
    filterStudentId: student.id,
    classId: student.classId,
    termKeyParam: termKey || "",
  });

  const card = payload?.cards?.[0];
  if (!payload || !card) return null;

  const totalMax = card.subjects.reduce((sum, s) => sum + Number(s.maxMarks || 0), 0);
  const rc = card.reportCard;
  const totals = card.totals;
  const schoolCode404 = school.code || school.udiseCode;
  const standard404 = String(card.student.standard || payload.exam.standard || "");
  const isUpper404 = isUpperPrimary404Standard(schoolCode404, standard404);
  const explicitAllUpper404 = isUpper404 && termKey === "all";
  const secondSession = termKey === "sem2" || termKey === "final" || termKey === "mid2";
  const activeUpperSession: "sem1" | "sem2" = secondSession ? "sem2" : "sem1";
  const upperTotalsSession: "sem1" | "sem2" | "annual" = explicitAllUpper404
    ? "annual"
    : activeUpperSession;
  const upperLabels404 = isUpper404
    ? upperPrimary404SessionLabels(
        upperTotalsSession,
        standard404,
        payload.exam.academicYear,
        payload.exam.name,
      )
    : null;
  const pragRows404 = isUpper404
    ? buildPragatiSubjectRows(
        card.subjects.map((s) => {
          const ex = s as typeof s & {
            theory1?: number | null;
            theory2?: number | null;
            internal1?: number | null;
            internal2?: number | null;
            absent1?: boolean;
            absent2?: boolean;
            letterGrade?: string | null;
          };
          const first =
            combineTheoryInternal(ex.theory1, ex.internal1) ??
            (ex.first != null ? Number(ex.first) : null);
          const second =
            combineTheoryInternal(ex.theory2, ex.internal2) ??
            (ex.second != null ? Number(ex.second) : null);
          return {
            name: s.name,
            code: s.code,
            maxMarks: s.maxMarks,
            first,
            second,
            absent1: Boolean(ex.absent1),
            absent2: Boolean(ex.absent2),
            letterGrade: ex.letterGrade ?? null,
          };
        }),
        {
          schoolCode: schoolCode404,
          standard: standard404,
          examTerm: explicitAllUpper404 ? "all" : activeUpperSession,
        },
      )
    : null;
  const upperTotals = pragRows404
    ? pragatiSessionTotals(pragRows404, upperTotalsSession, schoolCode404, standard404)
    : null;
  const upper =
    upperTotals && upperTotals.percentage != null
      ? {
          obtained: upperTotals.obtained,
          max: upperTotals.max,
          percent: upperTotals.percentage,
          grade: upperTotals.grade || "—",
          result:
            upperTotals.result === "પાસ"
              ? ("pass" as const)
              : upperTotals.result === "નાપાસ"
                ? ("fail" as const)
                : ("pending" as const),
        }
      : null;
  const storedResult = String(rc?.result || "");
  const appResult =
    upper && upper.result !== "pending"
      ? upper.result
      : card.resultStatus === "pass" || card.resultStatus === "fail"
        ? card.resultStatus
        : storedResult.includes("નાપાસ") || /\bfail\b/i.test(storedResult)
          ? "fail"
          : storedResult.includes("પાસ") || /\bpass\b/i.test(storedResult)
            ? "pass"
            : "pending";

  const verifiedSubjects: VerifiedSubjectRow[] = pragRows404
    ? pragRows404.flatMap((r) => {
        const max =
          upperTotalsSession === "annual"
            ? r.annualMax
            : upperTotalsSession === "sem1"
              ? r.sem1Max
              : r.sem2Max;
        const got =
          upperTotalsSession === "annual"
            ? r.annualObtained
            : upperTotalsSession === "sem1"
              ? r.sem1Obtained
              : r.sem2Obtained;
        const abs =
          upperTotalsSession === "annual"
            ? r.sem1Absent || r.sem2Absent
            : upperTotalsSession === "sem1"
              ? r.sem1Absent
              : r.sem2Absent;
        const grd =
          upperTotalsSession === "annual"
            ? r.annualGrade
            : upperTotalsSession === "sem1"
              ? r.sem1Grade
              : r.sem2Grade;
        if (max == null || (got == null && !abs)) return [];
        return [
          {
            nameEn: r.name,
            nameGu: subjectGuName(r.name),
            maxMarks: Number(max || 0),
            obtained: got,
            first: r.sem1Obtained,
            second: r.sem2Obtained,
            achievement: 0,
            grace: 0,
            finalMarks: got,
            grade: grd || null,
            isAbsent: abs,
          },
        ];
      })
    : card.subjects.map((s) => ({
        nameEn: s.name,
        nameGu: subjectGuName(s.name),
        maxMarks: Number(s.maxMarks || 0),
        obtained:
          s.marksObtained != null && Number(s.marksObtained) > 0
            ? s.marksObtained
            : (s.first ?? s.second ?? s.marksObtained),
        first: s.first ?? null,
        second: s.second ?? null,
        achievement: s.achievementMarks ?? 0,
        grace: s.graceMarks ?? 0,
        finalMarks: s.finalMarks,
        grade: s.letterGrade || s.grade || null,
        isAbsent: Boolean(s.isAbsent),
      }));

  return {
    verificationCode,
    verifiedAtIso,
    mode: isUpper404 && !explicitAllUpper404 ? "term" : "annual",
    school: schoolInfo,
    exam: {
      name: upperLabels404?.examName || payload.exam.name,
      academicYear: payload.exam.academicYear,
      standard: String(card.student.standard || payload.exam.standard || ""),
      section: String(card.student.section || payload.exam.section || ""),
      ...(upperLabels404
        ? {
            termLabelEn: upperLabels404.termLabelEn,
            termLabelGu: upperLabels404.termLabelGu,
          }
        : {}),
      isPublished: Boolean(payload.exam.isPublished),
    },
    student: {
      nameEn: studentFullNameEn(card.student),
      nameGu: studentFullNameGu(card.student),
      grNumber: card.student.grNumber || "",
      rollNumber: card.student.rollNumber || "",
      standard: String(card.student.standard || payload.exam.standard || ""),
      section: String(card.student.section || payload.exam.section || ""),
      dateOfBirth: card.student.dateOfBirth || "",
      childUid: card.student.childUid || "",
      seatNumber: card.student.examSeatNumber || rc?.passNumber || "",
    },
    summary: {
      obtained:
        upper && upper.result !== "pending"
          ? upper.obtained
          : totals?.totalFinal ?? rc?.totalMarks ?? null,
      max:
        upper && upper.result !== "pending"
          ? upper.max
          : totalMax > 0
            ? totalMax
            : null,
      percentage:
        upper && upper.result !== "pending"
          ? upper.percent
          : totals?.percentage ?? (rc?.percentage != null ? Number(rc.percentage) : null),
      grade:
        (upper && upper.result !== "pending" ? upper.grade : null) ||
        (totals && "grade" in totals ? (totals.grade as string | undefined) : null) ||
        rc?.grade ||
        null,
      rank:
        appResult === "pass" && rc?.rank != null && Number(rc.rank) > 0 ? rc.rank : null,
      result: appResult,
      resultText:
        appResult === "pass"
          ? "પાસ (PASS)"
          : appResult === "fail"
            ? "નાપાસ (FAIL)"
            : "અપૂર્ણ (PENDING)",
      passNumber: rc?.passNumber || card.student.examSeatNumber || null,
      attendancePresent: rc?.attendancePresent ?? null,
      attendanceTotal: rc?.attendanceTotal ?? null,
      achievementTotal: upper ? 0 : (totals?.totalAchievement ?? 0),
      graceTotal: upper ? 0 : (totals?.totalGrace ?? 0),
    },
    subjects: verifiedSubjects,
  };
}
