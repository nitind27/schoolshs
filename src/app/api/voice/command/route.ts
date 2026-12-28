import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { AuthError, requireAuth, type SessionUser } from "@/lib/auth";
import { getSupervisorClassIds } from "@/lib/supervisor-scope";
import { findStudentsByGrNumber } from "@/lib/gr-student-sync";
import { searchStudentIds } from "@/lib/student-search.server";
import { studentFullNameGu, studentListName } from "@/lib/student-names";
import {
  cleanLcDraftPayload,
  type LCDraftData,
  type LCExtraFields,
} from "@/lib/certificates/lc-draft";
import {
  lcGuText,
  lcBirthPlaceEn,
  lcMotherEn,
  lcMotherGu,
  type LCPrintText,
} from "@/lib/certificates/lc-bilingual";
import { formatDateDMYSlash } from "@/lib/certificates/gujarati-date";
import { isGujaratiScript } from "@/lib/gujarati/transliterate-core";
import {
  describeMarkChange,
  logMarkEdits,
  studentAuditLabel,
  writeChangeLog,
} from "@/lib/change-log";
import { loadSchoolExamRules } from "@/lib/results/exam-stats";
import { gradeFromPercent } from "@/lib/results/exam-rules";
import { computeResultStatus, computeStudentTotals } from "@/lib/results/calculations";
import {
  SUBJECT_SYNONYMS,
  compileVoicePlan,
  type VoiceActionTarget,
  type VoiceEditableField,
  type VoicePageActionKind,
} from "@/lib/voice/assistant-parser";

export type VoiceActionLink = {
  id: string;
  label: string;
  labelGu: string;
  href: string;
  category: "certificate" | "academic" | "student";
};

export type VoiceStudentSummary = {
  id: string;
  nameEn: string;
  nameGu: string;
  grNumber: string;
  rollNumber: string;
  standard: string;
  division: string;
  mobileNumber: string;
  birthPlace: string;
  motherName: string;
  status: string;
};

export type VoiceExamSummary = {
  id: string;
  name: string;
  academicYear: string;
  standard: string;
  subjects: { id: string; name: string; maxMarks: number }[];
};

const CERT_ROLES = new Set(["school_admin", "clerk", "supervisor", "super_admin"]);
const MARKS_ROLES = new Set(["school_admin", "teacher", "clerk", "supervisor", "super_admin"]);
const ACCOUNTING_ROLES = new Set(["school_admin", "clerk", "ca", "super_admin"]);

let lcDraftTableEnsured = false;
async function ensureLcDraftTableSafe() {
  if (lcDraftTableEnsured) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS \`studentlcdraft\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        \`schoolId\` VARCHAR(191) NOT NULL,
        \`studentId\` VARCHAR(191) NOT NULL,
        \`extraJson\` JSON NULL,
        \`printJson\` JSON NULL,
        \`fieldsJson\` JSON NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`studentlcdraft_studentId_key\`(\`studentId\`),
        UNIQUE INDEX \`studentlcdraft_schoolId_studentId_key\`(\`schoolId\`, \`studentId\`),
        INDEX \`studentlcdraft_schoolId_idx\`(\`schoolId\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);
    lcDraftTableEnsured = true;
  } catch {
    /* ignore if already present or read-only */
  }
}

const STUDENT_SELECT = {
  id: true,
  schoolId: true,
  classId: true,
  firstName: true,
  middleName: true,
  surname: true,
  firstNameGu: true,
  middleNameGu: true,
  surnameGu: true,
  grNumber: true,
  rollNumber: true,
  standard: true,
  section: true,
  mobileNumber: true,
  birthPlace: true,
  motherName: true,
  motherNameGu: true,
  status: true,
  schoolClass: {
    select: { id: true, standard: true, division: true, name: true },
  },
} as const;

type StudentRow = Awaited<ReturnType<typeof loadStudentById>>;

async function loadStudentById(studentId: string, schoolId: string) {
  return prisma.student.findFirst({
    where: { id: studentId, schoolId, status: { not: "archived" } },
    select: STUDENT_SELECT,
  });
}

function toStudentSummary(s: NonNullable<StudentRow>): VoiceStudentSummary {
  const std = s.schoolClass?.standard || s.standard || "";
  const div = s.schoolClass?.division || s.section || "";
  return {
    id: s.id,
    nameEn: studentListName(s) || "Student",
    nameGu: studentFullNameGu(s) || studentListName(s) || "વિદ્યાર્થી",
    grNumber: s.grNumber || "",
    rollNumber: s.rollNumber || "",
    standard: std,
    division: div,
    mobileNumber: s.mobileNumber || "",
    birthPlace: s.birthPlace || "",
    motherName: s.motherName || "",
    status: s.status || "enrolled",
  };
}

function buildStudentActions(studentId: string, role: string): VoiceActionLink[] {
  const actions: VoiceActionLink[] = [];
  if (CERT_ROLES.has(role)) {
    actions.push(
      {
        id: "lc",
        label: "Leaving Certificate (LC)",
        labelGu: "લિવિંગ સર્ટિફિકેટ (LC)",
        href: `/certificates/lc?studentId=${encodeURIComponent(studentId)}`,
        category: "certificate",
      },
      {
        id: "bonafide",
        label: "Bonafide Certificate",
        labelGu: "બોનાફાઇડ સર્ટિફિકેટ",
        href: `/certificates/bonafide?studentId=${encodeURIComponent(studentId)}`,
        category: "certificate",
      },
      {
        id: "character",
        label: "Character Certificate",
        labelGu: "ચરિત્ર પ્રમાણપત્ર",
        href: `/certificates/character?studentId=${encodeURIComponent(studentId)}`,
        category: "certificate",
      },
      {
        id: "gr",
        label: "General Register",
        labelGu: "જનરલ રજિસ્ટર (GR)",
        href: `/certificates/general-register?studentId=${encodeURIComponent(studentId)}`,
        category: "certificate",
      },
    );
  }
  if (MARKS_ROLES.has(role)) {
    actions.push(
      {
        id: "marks",
        label: "Marks Entry / Results",
        labelGu: "માર્ક્સ એન્ટ્રી / રિઝલ્ટ",
        href: `/results?studentId=${encodeURIComponent(studentId)}`,
        category: "academic",
      },
      {
        id: "analysis",
        label: "Result Analysis",
        labelGu: "રિઝલ્ટ એનાલિસિસ",
        href: `/students/${encodeURIComponent(studentId)}/analysis`,
        category: "academic",
      },
    );
  }
  actions.push({
    id: "profile",
    label: "Student Profile",
    labelGu: "વિદ્યાર્થી પ્રોફાઇલ",
    href: `/students/${encodeURIComponent(studentId)}`,
    category: "student",
  });
  if (CERT_ROLES.has(role)) {
    actions.push({
      id: "edit",
      label: "Edit Student Details",
      labelGu: "વિગતો સુધારો (Edit)",
      href: `/students/${encodeURIComponent(studentId)}/edit`,
      category: "student",
    });
  }
  return actions;
}

function checkNavigationPermission(path: string, role: string): { allowed: boolean; reasonGu: string; reasonEn: string } {
  if (path.startsWith("/accounting")) {
    return ACCOUNTING_ROLES.has(role)
      ? { allowed: true, reasonGu: "", reasonEn: "" }
      : {
          allowed: false,
          reasonGu: "એકાઉન્ટિંગ માટે એડમિન અથવા ક્લાર્ક લોગિન જરૂરી છે.",
          reasonEn: "Accounting requires Admin, Clerk, or CA access.",
        };
  }
  if (path.startsWith("/certificates") || path.startsWith("/admissions")) {
    return CERT_ROLES.has(role)
      ? { allowed: true, reasonGu: "", reasonEn: "" }
      : {
          allowed: false,
          reasonGu: "સર્ટિફિકેટ અને પ્રવેશ વિભાગ માટે એડમિન અથવા ક્લાર્ક લોગિન જરૂરી છે.",
          reasonEn: "Certificates & Admissions require Admin or Clerk access.",
        };
  }
  if (path.startsWith("/results")) {
    return MARKS_ROLES.has(role)
      ? { allowed: true, reasonGu: "", reasonEn: "" }
      : {
          allowed: false,
          reasonGu: "પરિણામ વિભાગ તમારા રોલ માટે ઉપલબ્ધ નથી.",
          reasonEn: "Results section is not enabled for your role.",
        };
  }
  return { allowed: true, reasonGu: "", reasonEn: "" };
}

function canSupervisorSee(
  supervisorClassIds: string[] | null,
  student: { classId?: string | null },
): boolean {
  if (supervisorClassIds === null) return true;
  return Boolean(student.classId && supervisorClassIds.includes(student.classId));
}

async function resolveStudent(
  session: SessionUser & { schoolId: string },
  opts: {
    query?: string;
    isGr?: boolean;
    activeStudentId?: string | null;
    supervisorClassIds: string[] | null;
  },
): Promise<{
  student: NonNullable<StudentRow> | null;
  candidates: NonNullable<StudentRow>[];
}> {
  const q = String(opts.query || "").trim();
  if (q) {
    if (opts.isGr || /^\d{1,8}$/.test(q)) {
      const grMatches = await findStudentsByGrNumber(session.schoolId, q);
      const visibleGrIds = grMatches
        .filter((m) => canSupervisorSee(opts.supervisorClassIds, m))
        .map((m) => m.id);
      if (visibleGrIds.length > 0) {
        const rows = await prisma.student.findMany({
          where: { id: { in: visibleGrIds }, schoolId: session.schoolId },
          select: STUDENT_SELECT,
          orderBy: { updatedAt: "desc" },
        });
        if (rows.length === 1) return { student: rows[0], candidates: rows };
        if (rows.length > 1) return { student: rows[0], candidates: rows };
      }
    }

    const ids = await searchStudentIds(prisma, {
      schoolId: session.schoolId,
      query: q,
      classIds: opts.supervisorClassIds ?? undefined,
      take: 8,
    });
    if (ids.length > 0) {
      const rows = await prisma.student.findMany({
        where: { id: { in: ids }, schoolId: session.schoolId, status: { not: "archived" } },
        select: STUDENT_SELECT,
      });
      if (rows.length === 1) return { student: rows[0], candidates: rows };
      if (rows.length > 1) return { student: null, candidates: rows };
    }
    return { student: null, candidates: [] };
  }

  if (opts.activeStudentId) {
    const active = await loadStudentById(opts.activeStudentId, session.schoolId);
    if (active && canSupervisorSee(opts.supervisorClassIds, active)) {
      return { student: active, candidates: [active] };
    }
  }

  return { student: null, candidates: [] };
}

async function loadExamsForStudent(schoolId: string, standard: string): Promise<VoiceExamSummary[]> {
  const selectExam = {
    id: true,
    name: true,
    academicYear: true,
    standard: true,
    subjects: {
      orderBy: { sortOrder: "asc" as const },
      select: { id: true, name: true, maxMarks: true },
    },
  };
  let rows = standard
    ? await prisma.exam.findMany({
        where: { schoolId, standard },
        orderBy: { updatedAt: "desc" },
        take: 5,
        select: selectExam,
      })
    : [];
  if (!rows.length) {
    rows = await prisma.exam.findMany({
      where: { schoolId },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: selectExam,
    });
  }
  return rows.map((e) => ({
    id: e.id,
    name: e.name,
    academicYear: e.academicYear,
    standard: e.standard || "",
    subjects: e.subjects,
  }));
}

function matchSubject<T extends { id: string; name: string }>(
  subjects: T[],
  subjectQuery: string,
): T | null {
  const needle = subjectQuery.trim().toLowerCase();
  if (!needle) return null;

  const exact = subjects.find((s) => s.name.trim().toLowerCase() === needle);
  if (exact) return exact;

  const matchedGroup = SUBJECT_SYNONYMS.find(
    (g) => g.canonical.some((c) => c.toLowerCase() === needle) || g.match.test(subjectQuery),
  );

  for (const s of subjects) {
    const subLower = s.name.trim().toLowerCase();
    if (subLower.includes(needle) || needle.includes(subLower)) return s;
    if (matchedGroup) {
      if (
        matchedGroup.match.test(s.name) ||
        matchedGroup.canonical.some((term) => subLower.includes(term.toLowerCase()))
      ) {
        return s;
      }
    }
  }
  return null;
}

const FIELD_LABELS: Record<VoiceEditableField, { en: string; gu: string }> = {
  birthPlace: { en: "Place of Birth", gu: "જન્મ સ્થળ" },
  nativePlace: { en: "Native Place", gu: "વતન" },
  motherName: { en: "Mother Name", gu: "માતાનું નામ" },
  mobileNumber: { en: "Mobile Number", gu: "મોબાઇલ નંબર" },
  admissionDate: { en: "Date of Admission", gu: "દાખલ તારીખ" },
  leavingDate: { en: "Leaving Date", gu: "શાળા છોડ્યા તારીખ" },
  reason: { en: "Reason for Leaving", gu: "શાળા છોડવાનું કારણ" },
  progress: { en: "Progress", gu: "અભ્યાસ / પ્રગતિ" },
  conduct: { en: "Conduct", gu: "વર્તણૂક" },
  remarks: { en: "Remarks", gu: "નોંધ / રિમાર્ક્સ" },
  outwardNo: { en: "Outward No.", gu: "જાવક નંબર" },
};

async function applyVoiceFieldUpdate(opts: {
  session: SessionUser & { schoolId: string };
  student: NonNullable<StudentRow>;
  field: VoiceEditableField;
  rawValue: string;
}): Promise<{ ok: boolean; speechGu: string; speechEn: string }> {
  const { session, student, field } = opts;
  const rawParts = opts.rawValue.includes("|||") ? opts.rawValue.split("|||") : null;
  let value = (rawParts ? rawParts[0] : opts.rawValue).trim();
  if (!value) {
    return {
      ok: false,
      speechGu: "નવી વિગત સ્પષ્ટ સંભળાઈ નથી. કૃપા કરીને ફરી બોલો.",
      speechEn: "I could not hear the new value clearly. Please repeat.",
    };
  }

  if (field === "admissionDate" || field === "leavingDate") {
    const formatted = formatDateDMYSlash(value);
    if (formatted) value = formatted;
  }

  const label = FIELD_LABELS[field];
  const explicitGu = rawParts?.[1]?.trim() || "";
  const guVal = explicitGu || (isGujaratiScript(value) ? value : lcGuText(value));
  const enVal = explicitGu ? value : isGujaratiScript(value) ? "" : value;

  // Update core Student record where applicable
  if (field === "birthPlace") {
    await prisma.student.update({
      where: { id: student.id },
      data: { birthPlace: value },
    });
  } else if (field === "motherName") {
    await prisma.student.update({
      where: { id: student.id },
      data: isGujaratiScript(value)
        ? { motherNameGu: value }
        : { motherName: value, motherNameGu: guVal || value },
    });
  } else if (field === "mobileNumber") {
    const digits = value.replace(/\D/g, "").slice(0, 15);
    if (digits.length < 10) {
      return {
        ok: false,
        speechGu: "મોબાઇલ નંબર ઓછામાં ઓછો 10 અંકનો હોવો જોઈએ.",
        speechEn: "Mobile number should be at least 10 digits.",
      };
    }
    value = digits;
    await prisma.student.update({
      where: { id: student.id },
      data: { mobileNumber: digits },
    });
  }

  // Keep StudentLcDraft in sync so LC & profile stay consistent permanently
  await ensureLcDraftTableSafe();
  const existingDraft = await prisma.studentLcDraft.findUnique({
    where: { schoolId_studentId: { schoolId: session.schoolId, studentId: student.id } },
  });
  const baseDraft: LCDraftData = cleanLcDraftPayload({
    extra: existingDraft?.extraJson ?? {},
    print: existingDraft?.printJson ?? {},
    fields: existingDraft?.fieldsJson ?? {},
  });

  const nextExtra: Partial<LCExtraFields> = { ...baseDraft.extra };
  const nextPrint: LCPrintText = { ...baseDraft.print };

  if (field === "birthPlace") {
    nextPrint.birthPlaceGu = guVal || value;
    if (enVal) nextPrint.birthPlaceEn = enVal;
    else if (!nextPrint.birthPlaceEn) nextPrint.birthPlaceEn = lcBirthPlaceEn(student);
  } else if (field === "nativePlace") {
    nextPrint.nativeGu = guVal || value;
    if (enVal) nextPrint.nativeEn = enVal;
  } else if (field === "motherName") {
    nextPrint.motherGu = guVal || lcMotherGu(student);
    if (enVal) nextPrint.motherEn = enVal;
    else if (!nextPrint.motherEn) nextPrint.motherEn = lcMotherEn(student);
  } else if (field === "admissionDate") {
    nextExtra.admissionDate = value;
  } else if (field === "leavingDate") {
    nextExtra.leavingDate = value;
  } else if (field === "reason") {
    nextExtra.reason = enVal || nextExtra.reason || value;
    nextPrint.reasonGu = guVal || value;
  } else if (field === "progress") {
    nextExtra.progress = enVal || nextExtra.progress || value;
    nextPrint.progressGu = guVal || value;
  } else if (field === "conduct") {
    nextExtra.conduct = enVal || nextExtra.conduct || value;
    nextPrint.conductGu = guVal || value;
  } else if (field === "remarks") {
    nextExtra.remarks = enVal || nextExtra.remarks || value;
    nextPrint.remarksGu = guVal || value;
  } else if (field === "outwardNo") {
    nextExtra.outwardNo = value;
  }

  await prisma.studentLcDraft.upsert({
    where: { schoolId_studentId: { schoolId: session.schoolId, studentId: student.id } },
    create: {
      schoolId: session.schoolId,
      studentId: student.id,
      extraJson: nextExtra,
      printJson: nextPrint,
      fieldsJson: baseDraft.fields,
    },
    update: {
      extraJson: nextExtra,
      printJson: nextPrint,
      fieldsJson: baseDraft.fields,
    },
  });

  // Sync matching General Register rows if present
  if (student.grNumber) {
    const grUpdate: Record<string, string> = {};
    if (field === "motherName") grUpdate.motherName = guVal || value;
    if (field === "birthPlace") grUpdate.birthPlaceJson = JSON.stringify([guVal || value]);
    if (field === "admissionDate") grUpdate.admissionDate = value;
    if (field === "leavingDate") grUpdate.leavingDate = value;
    if (field === "progress") grUpdate.progress = guVal || value;
    if (field === "conduct") grUpdate.conduct = guVal || value;
    if (field === "remarks") grUpdate.remarks = guVal || value;
    if (Object.keys(grUpdate).length > 0) {
      await prisma.generalRegisterEntry.updateMany({
        where: { schoolId: session.schoolId, studentId: student.id },
        data: grUpdate,
      });
    }
  }

  await writeChangeLog({
    actor: {
      userId: session.userId,
      name: session.name,
      role: session.role,
      schoolId: session.schoolId,
    },
    kind: "student",
    action: "voice_update",
    targetId: student.id,
    targetLabel: studentAuditLabel(student),
    summary: `Voice update · ${label.en}: ${value}`,
    lines: [{ field: `${label.en} (${label.gu})`, from: "—", to: value }],
  });

  const nameGu = studentFullNameGu(student) || studentListName(student);
  return {
    ok: true,
    speechGu: `${nameGu} નો ${label.gu} "${value}" તરીકે સેવ થઈ ગયો છે.`,
    speechEn: `Saved ${label.en} as "${value}" for ${studentListName(student)}.`,
  };
}

async function applyVoiceMarksUpdate(opts: {
  session: SessionUser & { schoolId: string };
  student: NonNullable<StudentRow>;
  examId?: string | null;
  subjectQuery: string;
  marks: number | null;
  isAbsent: boolean;
}): Promise<{ ok: boolean; speechGu: string; speechEn: string }> {
  const { session, student, subjectQuery, marks, isAbsent } = opts;
  const studentStd = student.schoolClass?.standard || student.standard || "";

  const exam = opts.examId
    ? await prisma.exam.findFirst({
        where: { id: opts.examId, schoolId: session.schoolId },
        include: { subjects: { orderBy: { sortOrder: "asc" } } },
      })
    : (await prisma.exam.findFirst({
        where: { schoolId: session.schoolId, ...(studentStd ? { standard: studentStd } : {}) },
        orderBy: { updatedAt: "desc" },
        include: { subjects: { orderBy: { sortOrder: "asc" } } },
      })) ??
      (await prisma.exam.findFirst({
        where: { schoolId: session.schoolId },
        orderBy: { updatedAt: "desc" },
        include: { subjects: { orderBy: { sortOrder: "asc" } } },
      }));

  if (!exam || !exam.subjects.length) {
    return {
      ok: false,
      speechGu: "આ વિદ્યાર્થી માટે કોઈ પરીક્ષા અથવા વિષય મળ્યો નથી. પહેલા પરીક્ષા પસંદ કરો.",
      speechEn: "No active exam or subjects found for this student.",
    };
  }

  const subject = matchSubject(exam.subjects, subjectQuery);
  if (!subject) {
    const names = exam.subjects.map((s) => s.name).join(", ");
    return {
      ok: false,
      speechGu: `"${subjectQuery}" વિષય મળ્યો નથી. ઉપલબ્ધ વિષયો: ${names}`,
      speechEn: `Subject "${subjectQuery}" not found. Available: ${names}`,
    };
  }

  const safeMarks = isAbsent ? 0 : Number(marks ?? NaN);
  if (!isAbsent && (!Number.isFinite(safeMarks) || safeMarks < 0 || safeMarks > subject.maxMarks)) {
    return {
      ok: false,
      speechGu: `${subject.name} ના માર્ક્સ 0 થી ${subject.maxMarks} વચ્ચે હોવા જોઈએ.`,
      speechEn: `Marks for ${subject.name} must be between 0 and ${subject.maxMarks}.`,
    };
  }

  const examRules = await loadSchoolExamRules(session.schoolId);
  const existing = await prisma.examResult.findUnique({
    where: {
      examId_subjectId_studentId: {
        examId: exam.id,
        subjectId: subject.id,
        studentId: student.id,
      },
    },
  });

  const pct = isAbsent || subject.maxMarks <= 0 ? 0 : (safeMarks / subject.maxMarks) * 100;
  const grade = isAbsent ? "AB" : gradeFromPercent(pct, examRules);

  await prisma.examResult.upsert({
    where: {
      examId_subjectId_studentId: {
        examId: exam.id,
        subjectId: subject.id,
        studentId: student.id,
      },
    },
    create: {
      examId: exam.id,
      subjectId: subject.id,
      studentId: student.id,
      marksObtained: safeMarks,
      isAbsent,
      grade,
    },
    update: {
      marksObtained: safeMarks,
      isAbsent,
      grade,
    },
  });

  const changeLine = describeMarkChange(
    subject.name,
    existing
      ? {
          marksObtained: existing.marksObtained,
          isAbsent: existing.isAbsent,
          graceMarks: existing.graceMarks,
          achievementMarks: existing.achievementMarks,
          remarks: existing.remarks,
        }
      : null,
    { marksObtained: safeMarks, isAbsent, graceMarks: existing?.graceMarks ?? 0, achievementMarks: existing?.achievementMarks ?? 0, remarks: existing?.remarks ?? null },
  );

  if (changeLine) {
    await logMarkEdits(
      {
        userId: session.userId,
        name: session.name,
        role: session.role,
        schoolId: session.schoolId,
      },
      exam.name,
      [{ studentId: student.id, studentLabel: studentAuditLabel(student), line: changeLine }],
    );
  }

  // Sync existing ReportCard if present
  const existingRc = await prisma.reportCard.findFirst({
    where: { studentId: student.id, examId: exam.id },
  });
  if (existingRc) {
    const allRes = await prisma.examResult.findMany({
      where: { studentId: student.id, examId: exam.id },
      include: { subject: { select: { maxMarks: true } } },
    });
    const subjectInputs = allRes.map((r) => ({
      marksObtained: r.marksObtained,
      achievementMarks: r.achievementMarks,
      graceMarks: r.graceMarks,
      maxMarks: r.subject.maxMarks,
      isAbsent: r.isAbsent,
    }));
    const totals = computeStudentTotals(subjectInputs, examRules);
    const resultStatus = computeResultStatus(
      totals.percentage,
      totals.totalGrace,
      examRules,
      subjectInputs,
    );
    await prisma.reportCard.update({
      where: { id: existingRc.id },
      data: {
        totalMarks: totals.totalFinal,
        percentage: totals.percentage,
        grade: totals.grade,
        result: resultStatus,
      },
    });
  }

  const nameGu = studentFullNameGu(student) || studentListName(student);
  return {
    ok: true,
    speechGu: isAbsent
      ? `${nameGu} ને ${exam.name} ના ${subject.name} વિષયમાં ગેરહાજર (AB) નોંધવામાં આવ્યા.`
      : `${nameGu} ના ${exam.name} ના ${subject.name} વિષયમાં ${safeMarks} માર્ક્સ સેવ થઈ ગયા.`,
    speechEn: isAbsent
      ? `Marked ${studentListName(student)} Absent (AB) in ${subject.name} (${exam.name}).`
      : `Saved ${safeMarks} marks in ${subject.name} (${exam.name}) for ${studentListName(student)}.`,
  };
}

export async function POST(request: NextRequest) {
  try {
    const authUser = await requireAuth([
      "school_admin",
      "teacher",
      "clerk",
      "supervisor",
      "ca",
      "super_admin",
    ]);
    const effectiveSchoolId = authUser.activeSchoolId || authUser.schoolId || "";
    if (!effectiveSchoolId) {
      return NextResponse.json({
        ok: false,
        intent: "help",
        speechGu: "કૃપા કરીને પહેલા તમારી શાળા પસંદ કરો (/admin માંથી કોઈ એક શાળામાં જાઓ).",
        speechEn: "Please select a school first before running school voice commands.",
      });
    }
    const session: SessionUser & { schoolId: string } = {
      ...authUser,
      schoolId: effectiveSchoolId,
    };
    const body = (await request.json().catch(() => ({}))) as {
      text?: string;
      activeStudentId?: string | null;
      examId?: string | null;
    };
    const rawText = String(body.text || "").trim();
    if (!rawText) {
      return NextResponse.json({ error: "Empty voice input" }, { status: 400 });
    }

    const supervisorClassIds = await getSupervisorClassIds(session);
    const plan = compileVoicePlan(rawText, Boolean(body.activeStudentId));

    let currentStudent: StudentRow = body.activeStudentId
      ? await loadStudentById(body.activeStudentId, session.schoolId)
      : null;
    if (currentStudent && !canSupervisorSee(supervisorClassIds, currentStudent)) {
      currentStudent = null;
    }

    let candidatesList: VoiceStudentSummary[] = [];
    let navigateTo: string | undefined;
    let clientAction: "print" | "back" | "stop" | "help" | "locale_gu" | "locale_en" | undefined;
    const pageActions: VoicePageActionKind[] = [];
    let refreshEvent = false;
    let overallOk = true;
    let primaryIntent: VoiceActionTarget["type"] = plan.steps[0]?.type ?? "help";
    const speechPartsGu: string[] = [];
    const speechPartsEn: string[] = [];

    for (const step of plan.steps) {
      if (step.type === "stop") {
        clientAction = "stop";
        speechPartsGu.push("ઠીક છે, વોઇસ આસિસ્ટન્ટ થોભાવું છું. જરૂર હોય ત્યારે ફરી બોલો — હે સ્કૂલ.");
        speechPartsEn.push("Paused voice assistant. Say 'Hey School' anytime.");
        continue;
      }

      if (step.type === "help") {
        clientAction = "help";
        speechPartsGu.push(
          "તમે બોલી શકો: 'GR 6731 નું LC ખોલો અને વતન વ્યારા લખો', 'ગુજરાતીમાં 85 માર્ક્સ ઉમેરો', 'આજની હાજરી કેટલી છે', અથવા 'પ્રિન્ટ કરો'.",
        );
        speechPartsEn.push(
          "Try: 'Open LC for GR 6731 and set native place Vyara', 'Add 85 marks in Gujarati', 'Today attendance', or 'Print'.",
        );
        continue;
      }

      if (step.type === "print") {
        clientAction = "print";
        speechPartsGu.push("પ્રિન્ટ ડાયલોગ ખોલું છું.");
        speechPartsEn.push("Opening print dialog.");
        continue;
      }

      if (step.type === "page_action") {
        pageActions.push(step.action);
        const labelMap: Record<VoicePageActionKind, { gu: string; en: string }> = {
          load_data: { gu: "વિદ્યાર્થી ડેટા લોડ કરું છું.", en: "Loading student data." },
          preview: { gu: "ટેમ્પલેટ પ્રિવ્યૂ બતાવું છું.", en: "Opening template preview." },
          save: { gu: "ફેરફાર સેવ કરું છું.", en: "Saving changes." },
        };
        speechPartsGu.push(labelMap[step.action].gu);
        speechPartsEn.push(labelMap[step.action].en);
        continue;
      }

      if (step.type === "back") {
        clientAction = "back";
        speechPartsGu.push("પાછળના પેજ પર જાઉં છું.");
        speechPartsEn.push("Going back.");
        continue;
      }

      if (step.type === "locale") {
        clientAction = step.locale === "gu" ? "locale_gu" : "locale_en";
        speechPartsGu.push(step.locale === "gu" ? "ભાષા ગુજરાતીમાં બદલી છે." : "Switched language to English.");
        speechPartsEn.push(step.locale === "gu" ? "Switched language to Gujarati." : "Switched language to English.");
        continue;
      }

      if (step.type === "daily_summary") {
        const now = new Date();
        const istParts = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).formatToParts(now);
        const y = Number(istParts.find((p) => p.type === "year")?.value || now.getFullYear());
        const m = Number(istParts.find((p) => p.type === "month")?.value || now.getMonth() + 1);
        const dKey = String(Number(istParts.find((p) => p.type === "day")?.value || now.getDate()));

        const [enrolledCount, monthRows] = await Promise.all([
          prisma.student.count({
            where: {
              schoolId: session.schoolId,
              status: { notIn: ["archived", "left", "inactive"] },
              ...(supervisorClassIds ? { classId: { in: supervisorClassIds } } : {}),
            },
          }),
          prisma.studentAttendanceMonth.findMany({
            where: {
              schoolId: session.schoolId,
              month: m,
              year: y,
              ...(supervisorClassIds ? { classId: { in: supervisorClassIds } } : {}),
            },
            select: { daysJson: true },
            take: 5000,
          }),
        ]);

        let presentToday = 0;
        let absentToday = 0;
        for (const row of monthRows) {
          try {
            const days = JSON.parse(row.daysJson || "{}") as Record<string, string>;
            const val = String(days[dKey] || "").toUpperCase();
            if (val === "P" || val === "1" || val === "PRESENT") presentToday += 1;
            else if (val === "A" || val === "0" || val === "ABSENT") absentToday += 1;
          } catch {
            /* ignore malformed daysJson */
          }
        }

        const attendanceNoteGu =
          presentToday + absentToday > 0
            ? `આજે ${presentToday} વિદ્યાર્થી હાજર અને ${absentToday} ગેરહાજર નોંધાયેલા છે.`
            : "આજની હાજરી હજી નોંધાઈ નથી.";
        const attendanceNoteEn =
          presentToday + absentToday > 0
            ? `Today's attendance: ${presentToday} present, ${absentToday} absent.`
            : "Today's attendance has not been marked yet.";

        speechPartsGu.push(`શાળામાં કુલ ${enrolledCount} સક્રિય વિદ્યાર્થીઓ છે. ${attendanceNoteGu}`);
        speechPartsEn.push(`Total active students: ${enrolledCount}. ${attendanceNoteEn}`);
        continue;
      }

      if (step.type === "navigate") {
        const perm = checkNavigationPermission(step.path, session.role);
        if (!perm.allowed) {
          overallOk = false;
          speechPartsGu.push(perm.reasonGu);
          speechPartsEn.push(perm.reasonEn);
        } else {
          navigateTo = step.path;
          speechPartsGu.push(`${step.labelGu} ખોલું છું.`);
          speechPartsEn.push(`Opening ${step.label}.`);
        }
        continue;
      }

      if (step.type === "lookup_student") {
        const { student, candidates } = await resolveStudent(session, {
          query: step.query,
          isGr: step.isGr,
          supervisorClassIds,
        });
        if (candidates.length > 1 && !step.isGr) {
          candidatesList = candidates.map(toStudentSummary);
          speechPartsGu.push(`${candidatesList.length} વિદ્યાર્થી મળ્યા છે. સ્ક્રીન પરથી પસંદ કરો અથવા GR નંબર બોલો.`);
          speechPartsEn.push(`Found ${candidatesList.length} students. Tap one or speak GR number.`);
          break;
        }
        if (!student) {
          overallOk = false;
          speechPartsGu.push(`"${step.query}" માટે કોઈ વિદ્યાર્થી મળ્યો નથી.`);
          speechPartsEn.push(`No student found for "${step.query}".`);
          break;
        }
        currentStudent = student;
        if (plan.steps.length === 1) {
          const sum = toStudentSummary(student);
          speechPartsGu.push(
            `GR ${sum.grNumber || "-"}, ${sum.nameGu}, ધોરણ ${sum.standard || "-"}. હવે બોલો — લિવિંગ સર્ટિફિકેટ, બોનાફાઇડ, માર્ક્સ કે કોઈ સુધારો.`,
          );
          speechPartsEn.push(
            `Found ${sum.nameEn}, GR ${sum.grNumber || "-"}, Class ${sum.standard || "-"}. What would you like to do?`,
          );
        }
        continue;
      }

      if (step.type === "student_doc") {
        const resolved = step.studentQuery
          ? await resolveStudent(session, {
              query: step.studentQuery,
              isGr: /^\d{1,8}$/.test(step.studentQuery),
              activeStudentId: currentStudent?.id,
              supervisorClassIds,
            })
          : { student: currentStudent, candidates: [] };

        if (resolved.student) currentStudent = resolved.student;

        if (!currentStudent) {
          const genericPathMap: Record<typeof step.doc, string> = {
            lc: "/certificates/lc",
            bonafide: "/certificates/bonafide",
            character: "/certificates/character",
            gr: "/certificates/general-register",
            profile: "/students",
            edit: "/students",
            analysis: "/results/student",
            marks: "/results/entry",
          };
          const fallbackPath = genericPathMap[step.doc];
          const perm = checkNavigationPermission(fallbackPath, session.role);
          if (!perm.allowed) {
            overallOk = false;
            speechPartsGu.push(perm.reasonGu);
            speechPartsEn.push(perm.reasonEn);
          } else {
            navigateTo = fallbackPath;
            speechPartsGu.push("વિભાગ ખોલું છું. ચોક્કસ વિદ્યાર્થી માટે GR નંબર બોલો.");
            speechPartsEn.push("Opening section. Speak a GR number to pick a student.");
          }
          continue;
        }

        const studentActions = buildStudentActions(currentStudent.id, session.role);
        const chosen = studentActions.find((a) => a.id === step.doc);
        if (!chosen) {
          overallOk = false;
          speechPartsGu.push("આ વિભાગ તમારા રોલ માટે ઉપલબ્ધ નથી.");
          speechPartsEn.push("This document is not enabled for your role.");
        } else {
          navigateTo = chosen.href;
          const sum = toStudentSummary(currentStudent);
          speechPartsGu.push(`${sum.nameGu} માટે ${chosen.labelGu} ખોલું છું.`);
          speechPartsEn.push(`Opening ${chosen.label} for ${sum.nameEn}.`);
        }
        continue;
      }

      if (step.type === "marks_update") {
        primaryIntent = "marks_update";
        if (!MARKS_ROLES.has(session.role)) {
          overallOk = false;
          speechPartsGu.push("માર્ક્સ ઉમેરવા માટે એડમિન, શિક્ષક અથવા ક્લાર્ક લોગિન જરૂરી છે.");
          speechPartsEn.push("Marks updates require Admin, Teacher, or Clerk access.");
          continue;
        }
        if (step.studentQuery) {
          const resolved = await resolveStudent(session, {
            query: step.studentQuery,
            isGr: /^\d{1,8}$/.test(step.studentQuery),
            activeStudentId: currentStudent?.id,
            supervisorClassIds,
          });
          if (resolved.student) currentStudent = resolved.student;
        }
        if (!currentStudent) {
          overallOk = false;
          speechPartsGu.push("પહેલા વિદ્યાર્થીનો GR નંબર બોલો, પછી માર્ક્સ બોલો.");
          speechPartsEn.push("Please speak a student GR number before updating marks.");
          continue;
        }
        const res = await applyVoiceMarksUpdate({
          session,
          student: currentStudent,
          examId: body.examId,
          subjectQuery: step.subjectQuery,
          marks: step.marks,
          isAbsent: step.isAbsent,
        });
        if (!res.ok) overallOk = false;
        else refreshEvent = true;
        speechPartsGu.push(res.speechGu);
        speechPartsEn.push(res.speechEn);
        continue;
      }

      if (step.type === "field_update") {
        primaryIntent = "field_update";
        if (!CERT_ROLES.has(session.role)) {
          overallOk = false;
          speechPartsGu.push("વિદ્યાર્થી કે LC ની માહિતી સુધારવા માટે એડમિન અથવા ક્લાર્ક લોગિન જરૂરી છે.");
          speechPartsEn.push("Editing student or LC records requires Admin or Clerk access.");
          continue;
        }
        if (step.studentQuery) {
          const resolved = await resolveStudent(session, {
            query: step.studentQuery,
            isGr: /^\d{1,8}$/.test(step.studentQuery),
            activeStudentId: currentStudent?.id,
            supervisorClassIds,
          });
          if (resolved.student) currentStudent = resolved.student;
        }
        if (!currentStudent) {
          overallOk = false;
          speechPartsGu.push("કયા વિદ્યાર્થીની માહિતી બદલવી છે? પહેલા GR નંબર બોલો.");
          speechPartsEn.push("Which student should I update? Please say the GR number first.");
          continue;
        }
        const res = await applyVoiceFieldUpdate({
          session,
          student: currentStudent,
          field: step.field,
          rawValue: step.value,
        });
        if (!res.ok) overallOk = false;
        else {
          refreshEvent = true;
          currentStudent = (await loadStudentById(currentStudent.id, session.schoolId)) ?? currentStudent;
        }
        speechPartsGu.push(res.speechGu);
        speechPartsEn.push(res.speechEn);
      }
    }

    const summaryStudent = currentStudent ? toStudentSummary(currentStudent) : undefined;
    const actions = currentStudent ? buildStudentActions(currentStudent.id, session.role) : undefined;
    const exams = summaryStudent
      ? await loadExamsForStudent(session.schoolId, summaryStudent.standard)
      : undefined;

    return NextResponse.json({
      ok: overallOk,
      intent: primaryIntent,
      planSummaryGu: plan.summaryGu,
      planSummaryEn: plan.summaryEn,
      stepsCount: plan.steps.length,
      navigateTo,
      clientAction,
      pageActions: pageActions.length ? pageActions : undefined,
      student: summaryStudent,
      candidates: candidatesList.length > 1 ? candidatesList : undefined,
      actions,
      exams,
      refreshEvent,
      speechGu: speechPartsGu.join(" ") || "આદેશ પૂર્ણ થયો.",
      speechEn: speechPartsEn.join(" ") || "Done.",
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Voice command failed:", err);
    return NextResponse.json({ error: "Voice command failed" }, { status: 500 });
  }
}
