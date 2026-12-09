import { prisma } from "@/lib/db";
import {
  getMarksSheetConfig,
  isStd10SectionA,
  SONGADH_UPPER_PRIMARY_STD68_SUBJECTS,
  SONGADH_UPPER_PRIMARY_SUBJECTS,
  SONGADH_PRIMARY_CODE,
  songadhPrimarySubjectsForStandard,
  type MarksSheetConfig,
  type MarksSheetSubjectDef,
} from "@/lib/results/marks-sheet-config";
import {
  defaultExamTermMeta,
  serializeExamTermMeta,
  parseExamTermMeta,
  applyTermMetaToSheetConfig,
  filterMarksSheetExamRowsForSchool,
  upperPrimaryResultTermMeta,
  isReplaceableUpperPrimaryMeta,
  songadhHs1112TermMeta,
  isReplaceableSongadhHsMeta,
  secondaryStd9TermMeta,
  secondaryStd10TermMeta,
  resolveExamSubjectMaxMarks,
  SONGADH_HS_SCHOOL_CODE,
} from "@/lib/results/exam-terms";
import { resultSessionName } from "@/lib/results/config";

export type ClassSubjectRecord = {
  id: string;
  classId: string;
  name: string;
  code: string;
  shortName: string;
  type: string;
  maxMarks: number;
  sortOrder: number;
  isActive: boolean;
};

export type ClassSubjectInput = {
  id?: string;
  name: string;
  code: string;
  shortName?: string;
  type?: "numeric" | "grade";
  maxMarks?: number;
  sortOrder?: number;
  isActive?: boolean;
};

type SchoolClassRef = {
  id: string;
  standard: string;
  section: string;
  stream: string;
  academicYear: string;
};

export function defaultSubjectsForClass(
  standard: string,
  stream?: string | null,
  schoolCode?: string | null,
  section?: string | null,
): MarksSheetSubjectDef[] {
  return getMarksSheetConfig(standard, stream, schoolCode, section).subjects;
}

export function classSubjectsToMarksSheetConfig(
  subjects: ClassSubjectRecord[],
): MarksSheetConfig {
  const base = getMarksSheetConfig("10");
  const active = subjects
    .filter((s) => s.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return {
    ...base,
    subjects: active.map((s) => ({
      name: s.name,
      shortName: s.shortName || s.name.slice(0, 2),
      type: s.type === "grade" ? "grade" : "numeric",
      code: s.code,
      // Always keep class maxMarks (incl. 100) so sync never inherits a year-sum (200).
      ...(s.type !== "grade" && s.maxMarks > 0 ? { maxMarks: s.maxMarks } : {}),
    })),
  };
}

export async function listClassSubjects(classId: string): Promise<ClassSubjectRecord[]> {
  return prisma.classSubject.findMany({
    where: { classId },
    orderBy: { sortOrder: "asc" },
  });
}

export async function seedClassSubjects(
  classId: string,
  standard: string,
  stream?: string | null,
  schoolCode?: string | null,
  section?: string | null,
): Promise<ClassSubjectRecord[]> {
  const existing = await prisma.classSubject.count({ where: { classId } });
  if (existing > 0) return listClassSubjects(classId);

  let sec = section;
  if (sec == null) {
    const cls = await prisma.schoolClass.findUnique({
      where: { id: classId },
      select: { section: true },
    });
    sec = cls?.section ?? null;
  }

  const defaults = defaultSubjectsForClass(standard, stream, schoolCode, sec);
  await prisma.classSubject.createMany({
    data: defaults.map((s, i) => ({
      classId,
      name: s.name,
      code: s.code,
      shortName: s.shortName,
      type: s.type,
      maxMarks: s.type === "grade" ? 0 : s.maxMarks ?? 100,
      sortOrder: i,
      isActive: true,
    })),
  });

  return listClassSubjects(classId);
}

/**
 * Std 10 language elective (24261004405):
 * - Section A → keep Sanskrit, drop Hindi from results sheet
 * - Other sections → keep Hindi, drop Sanskrit
 */
export async function ensureStd10LanguageElective(
  classId: string,
  standard?: string | null,
  section?: string | null,
): Promise<boolean> {
  let std = String(standard || "").trim().replace(/^0+/, "");
  let sec = section ?? null;
  if (!std || sec == null) {
    const cls = await prisma.schoolClass.findUnique({
      where: { id: classId },
      select: { standard: true, section: true },
    });
    if (!cls) return false;
    std = String(cls.standard || "").trim().replace(/^0+/, "");
    sec = cls.section;
  }
  if (std !== "10") return false;

  const keepSan = isStd10SectionA(sec);
  const keepCode = keepSan ? "SAN" : "HIN";
  const dropCode = keepSan ? "HIN" : "SAN";
  const keepDef: MarksSheetSubjectDef = keepSan
    ? { name: "સંસ્કૃત", shortName: "સં", type: "numeric", code: "SAN" }
    : { name: "હિન્દી", shortName: "હિ", type: "numeric", code: "HIN" };

  const existing = await listClassSubjects(classId);
  let changed = false;

  const drop = existing.filter(
    (s) =>
      s.code.toUpperCase() === dropCode ||
      (dropCode === "HIN" && /હિન્દી|hindi/i.test(s.name)) ||
      (dropCode === "SAN" && /સંસ્કૃત|sanskrit/i.test(s.name)),
  );
  for (const s of drop) {
    if (s.isActive) {
      await prisma.classSubject.update({
        where: { id: s.id },
        data: { isActive: false },
      });
      changed = true;
    }
  }

  const keep =
    existing.find((s) => s.code.toUpperCase() === keepCode) ||
    existing.find(
      (s) =>
        (keepCode === "HIN" && /હિન્દી|hindi/i.test(s.name)) ||
        (keepCode === "SAN" && /સંસ્કૃત|sanskrit/i.test(s.name)),
    );

  if (!keep) {
    const order = existing.reduce((max, s) => Math.max(max, s.sortOrder), -1) + 1;
    // Insert language after English when possible
    const eng = existing.find((s) => s.code.toUpperCase() === "ENG");
    await prisma.classSubject.create({
      data: {
        classId,
        name: keepDef.name,
        code: keepDef.code,
        shortName: keepDef.shortName,
        type: keepDef.type,
        maxMarks: 100,
        sortOrder: eng ? eng.sortOrder + 1 : order,
        isActive: true,
      },
    });
    changed = true;
  } else if (
    !keep.isActive ||
    keep.code !== keepDef.code ||
    keep.name !== keepDef.name
  ) {
    await prisma.classSubject.update({
      where: { id: keep.id },
      data: {
        isActive: true,
        code: keepDef.code,
        name: keepDef.name,
        shortName: keepDef.shortName,
        type: "numeric",
        maxMarks: keep.maxMarks > 0 ? keep.maxMarks : 100,
      },
    });
    changed = true;
  }

  return changed;
}

/** Align exam HIN/SAN rows to class section and keep existing marks. */
export async function ensureStd10ExamLanguageForSection(
  examId: string,
  section?: string | null,
): Promise<"HIN" | "SAN" | null> {
  const keepCode: "HIN" | "SAN" = isStd10SectionA(section) ? "SAN" : "HIN";
  await rematerializeStd10LanguageExamSubject(examId, keepCode);
  return keepCode;
}

/** Std 9–10 grade subjects that must appear on Songadh secondary result sheet. */
export const SECONDARY_GRADE_SUBJECTS: MarksSheetSubjectDef[] = [
  { name: "શા. શિક્ષણ", shortName: "શા.શિ", type: "grade", code: "PE" },
  { name: "ચિત્રકામ", shortName: "ચિ", type: "grade", code: "ART" },
];

/**
 * Ensure PE + Drawing exist on Std 9–10 class sheets (active, type=grade).
 * 10-A was missing these after board-code subject lists were used.
 */
export async function ensureSecondaryGradeSubjects(
  classId: string,
  standard?: string | null,
): Promise<boolean> {
  let std = String(standard || "").trim().replace(/^0+/, "");
  if (!std) {
    const cls = await prisma.schoolClass.findUnique({
      where: { id: classId },
      select: { standard: true },
    });
    std = String(cls?.standard || "").trim().replace(/^0+/, "");
  }
  if (std !== "9" && std !== "10") return false;

  const existing = await listClassSubjects(classId);
  let order = existing.reduce((max, s) => Math.max(max, s.sortOrder), -1);
  let changed = false;

  for (const def of SECONDARY_GRADE_SUBJECTS) {
    const found =
      existing.find((s) => subjectsShareIdentity(def, s)) ||
      existing.find((s) => s.code.toUpperCase() === def.code) ||
      existing.find((s) => s.name === def.name);

    if (!found) {
      order += 1;
      await prisma.classSubject.create({
        data: {
          classId,
          name: def.name,
          code: def.code,
          shortName: def.shortName,
          type: "grade",
          maxMarks: 0,
          sortOrder: order,
          isActive: true,
        },
      });
      changed = true;
      continue;
    }

    if (
      !found.isActive ||
      found.type !== "grade" ||
      found.code !== def.code ||
      found.name !== def.name ||
      found.maxMarks !== 0
    ) {
      await prisma.classSubject.update({
        where: { id: found.id },
        data: {
          isActive: true,
          type: "grade",
          code: def.code,
          name: def.name,
          shortName: def.shortName || found.shortName,
          maxMarks: 0,
        },
      });
      changed = true;
    }
  }

  return changed;
}

/** Ensure PE + Drawing exam subject rows exist (maxMarks 0 = grade). */
export async function ensureSecondaryGradeExamSubjects(examId: string): Promise<boolean> {
  const existing = await prisma.examSubject.findMany({
    where: { examId },
    orderBy: { sortOrder: "asc" },
  });
  let order = existing.reduce((max, s) => Math.max(max, s.sortOrder), -1);
  let changed = false;

  for (const def of SECONDARY_GRADE_SUBJECTS) {
    const found =
      existing.find((s) => subjectsShareIdentity(def, s)) ||
      existing.find((s) => String(s.code || "").toUpperCase() === def.code) ||
      existing.find((s) => s.name === def.name);

    if (!found) {
      order += 1;
      await prisma.examSubject.create({
        data: {
          examId,
          name: def.name,
          code: def.code,
          maxMarks: 0,
          sortOrder: order,
        },
      });
      changed = true;
      continue;
    }

    if (
      found.code !== def.code ||
      found.name !== def.name ||
      found.maxMarks !== 0
    ) {
      await prisma.examSubject.update({
        where: { id: found.id },
        data: {
          code: def.code,
          name: def.name,
          maxMarks: 0,
        },
      });
      changed = true;
    }
  }

  return changed;
}

const SONGADH_UPPER_PRIMARY_CODE = "24261004404";

function matchesUpperPrimarySubject(
  subject: ClassSubjectRecord,
  def: MarksSheetSubjectDef,
) {
  const c = subject.code.toUpperCase();
  const dc = def.code.toUpperCase();
  if (c === dc) return true;
  if (subject.name === def.name) return true;
  if (dc === "SOCI" && (c === "SS" || /સામાજિક|સામાજીક|સા\.?વિજ્ઞાન|social/i.test(subject.name))) return true;
  if (dc === "DWR" && (c === "ART" || /ચિત્ર/i.test(subject.name))) return true;
  if (dc === "SANS" && (c === "SAN" || /સંસ્કૃત|sanskrit/i.test(subject.name))) return true;
  if (dc === "COMP" && /કોમ્પ્યુટર|કમ્પ્યુટર|computer/i.test(subject.name)) return true;
  if (dc === "PE" && /શારીરિક|શા\.?\s*શિક્ષણ|physical/i.test(subject.name)) return true;
  if (dc === "GK" && /સામાન્ય|general knowledge|\bgk\b/i.test(subject.name)) return true;
  return false;
}

/**
 * School 24261004404:
 * - Std 6–8: ensure all 11 subjects (including સંસ્કૃત) in exact પ્રગતિપત્રક line-wise order.
 * - Other standards: ensure COMP, PE, GK extras.
 */
export async function ensureSongadhUpperPrimarySubjects(
  schoolId: string,
  classId: string,
  standard?: string | null,
): Promise<boolean> {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { code: true, udiseCode: true },
  });
  const codes = [school?.code, school?.udiseCode].map((c) => (c || "").trim());
  if (!codes.includes(SONGADH_UPPER_PRIMARY_CODE)) return false;

  let std = String(standard || "").trim().replace(/^0+/, "");
  if (!std) {
    const cls = await prisma.schoolClass.findUnique({
      where: { id: classId },
      select: { standard: true },
    });
    std = String(cls?.standard || "").trim().replace(/^0+/, "");
  }
  const isStd68 = std === "6" || std === "7" || std === "8";
  const targetDefs = isStd68
    ? SONGADH_UPPER_PRIMARY_STD68_SUBJECTS
    : SONGADH_UPPER_PRIMARY_SUBJECTS;

  const existing = await listClassSubjects(classId);
  let tailOrder = existing.reduce((max, s) => Math.max(max, s.sortOrder), -1);
  const taken = new Set<string>();
  let changed = false;

  for (let idx = 0; idx < targetDefs.length; idx++) {
    const def = targetDefs[idx]!;
    const found =
      existing.find(
        (s) => !taken.has(s.id) && s.code.toUpperCase() === def.code.toUpperCase(),
      ) ||
      existing.find((s) => !taken.has(s.id) && matchesUpperPrimarySubject(s, def));
    const wantOrder = isStd68 ? idx : ++tailOrder;
    if (!found) {
      await prisma.classSubject.create({
        data: {
          classId,
          name: def.name,
          code: def.code,
          shortName: def.shortName,
          type: def.type,
          maxMarks: 100,
          sortOrder: wantOrder,
          isActive: true,
        },
      });
      changed = true;
      continue;
    }
    taken.add(found.id);
    const needSortUpdate = isStd68 && found.sortOrder !== idx;
    if (
      found.name !== def.name ||
      found.code !== def.code ||
      found.shortName !== def.shortName ||
      found.type !== def.type ||
      found.maxMarks !== 100 ||
      !found.isActive ||
      needSortUpdate
    ) {
      await prisma.classSubject.update({
        where: { id: found.id },
        data: {
          name: def.name,
          code: def.code,
          shortName: def.shortName,
          type: def.type,
          maxMarks: 100,
          isActive: true,
          ...(isStd68 ? { sortOrder: idx } : {}),
        },
      });
      changed = true;
    }
  }

  return changed;
}

/**
 * For school 24261004403 — seed class subjects from the notebook scheme.
 * બાલવાટિકા / Std 1-2: 10+40=50 · Std 3-5: 80+20=100
 * Only acts when class has NO subjects yet (seeding), not overwriting manual edits.
 */
export async function ensureSongadhPrimarySubjects(
  schoolCode: string | null | undefined,
  classId: string,
  standard?: string | null,
): Promise<boolean> {
  if ((schoolCode || "").trim() !== SONGADH_PRIMARY_CODE) return false;

  const defs = songadhPrimarySubjectsForStandard(standard || "");
  if (!defs?.length) return false;

  const existingCount = await prisma.classSubject.count({ where: { classId } });
  if (existingCount > 0) return false;

  await prisma.classSubject.createMany({
    data: defs.map((s, i) => ({
      classId,
      name: s.name,
      code: s.code,
      shortName: s.shortName,
      type: s.type,
      maxMarks: s.maxMarks ?? 100,
      sortOrder: i,
      isActive: true,
    })),
  });

  return true;
}

export async function getClassMarksSheetConfig(
  classId: string,
  standard?: string,
  stream?: string | null,
  schoolId?: string,
): Promise<MarksSheetConfig> {
  // Resolve school code once for school-specific subject logic
  let schoolCode: string | null = null;
  if (schoolId) {
    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { code: true, udiseCode: true },
    });
    schoolCode = (school?.code || school?.udiseCode || "").trim() || null;
  }

  let subjects = await listClassSubjects(classId);
  const active = subjects.filter((s) => s.isActive);

  let section: string | null = null;
  {
    const cls = await prisma.schoolClass.findUnique({
      where: { id: classId },
      select: { section: true, standard: true },
    });
    section = cls?.section ?? null;
    if (!standard && cls?.standard) standard = cls.standard;
  }

  if (active.length === 0 && standard) {
    subjects = await seedClassSubjects(
      classId,
      standard,
      stream,
      schoolCode,
      section,
    );
  }

  if (schoolId) {
    // School 24261004404 — ensure 11 subjects (Std 6–8 in exact line-wise order, incl. સંસ્કૃત)
    const changed404 = await ensureSongadhUpperPrimarySubjects(schoolId, classId, standard);
    // School 24261004403 — ensure class-wise subjects are correct
    const changed403 = await ensureSongadhPrimarySubjects(schoolCode, classId, standard);
    // Std 10: A → Sanskrit; other sections → Hindi
    const changedLang = await ensureStd10LanguageElective(
      classId,
      standard,
      section,
    );
    // Std 9–10: PE + Drawing grade rows (missing on some 10-A board-code sheets)
    const changedPeArt = await ensureSecondaryGradeSubjects(classId, standard);
    if (changed404 || changed403 || changedLang || changedPeArt) {
      subjects = await listClassSubjects(classId);
    }
  } else {
    const changedLang = await ensureStd10LanguageElective(
      classId,
      standard,
      section,
    );
    const changedPeArt = await ensureSecondaryGradeSubjects(classId, standard);
    if (changedLang || changedPeArt) subjects = await listClassSubjects(classId);
  }

  if (subjects.filter((s) => s.isActive).length === 0) {
    return getMarksSheetConfig(standard || "10", stream, schoolCode, section);
  }

  const config = classSubjectsToMarksSheetConfig(subjects);
  // Defense: never expose Computer on HS 11–12 sheets even if leftover in DB
  if (!standardAllowsComputerSubject(standard)) {
    return {
      ...config,
      subjects: config.subjects.filter(
        (s) =>
          s.code.toUpperCase() !== "COMP" &&
          !/કોમ્પ્યુટર|કમ્પ્યુટર|computer|ict/i.test(s.name),
      ),
    };
  }
  return config;
}

function foldSubjectName(value: string) {
  return value.toLowerCase().replace(/[.\s_/·\-–—&]+/g, "");
}

const EXAM_SUBJECT_ALIASES: Record<string, string[]> = {
  GUJ: ["ગુજરાતી", "ગુજરાતી (ભાષા)", "gujarati", "guj", "ભાષા", "001"],
  ENG: ["અંગ્રેજી", "english", "eng", "013"],
  HIN: ["હિન્દી", "hindi", "hin"],
  MATH: ["ગણિત", "math", "maths", "mathematics", "14", "014"],
  SCI: [
    "વિજ્ઞાન",
    "વિજ્ઞાન અને ટેક્નોલોજી",
    "science",
    "scienceandtechnology",
    "sci",
    "15",
    "015",
  ],
  SAN: ["સંસ્કૃત", "sanskrit", "san"],
  COMP: ["કોમ્પ્યુટર", "કમ્પ્યુટર", "computer"],
  PE: [
    "શારીરિક શિક્ષણ",
    "શા. શિક્ષણ",
    "શા. & શિ.",
    "સ્વા.અને શા.શિક્ષણ",
    "health & physical ed.",
    "physical education",
  ],
  PT: ["p.t.", "pt", "શારીરિક શિક્ષણ"],
  GK: ["સામાન્ય જ્ઞાન", "સામ.જ", "general knowledge", "gk"],
  SS: [
    "સામાજિક વિજ્ઞાન",
    "સામાજીક વિજ્ઞાન",
    "સામાજિક જ્ઞાન",
    "સમાજશાસ્ત્ર",
    "સામાજ",
    "social science",
    "સા.વિજ્ઞાન",
    "12",
    "012",
  ],
  CURR: ["અભ્યાસક્રમ", "curriculum"],
  NYAYA: ["ન્યાયશાસ્ત્ર"],
  ENV: ["પર્યાવરણ", "પર્યાવ", "environment"],
};

/** Board numeric codes used on Songadh HS class subjects ↔ canonical keys. */
const BOARD_CODE_TO_IDENTITY: Record<string, string> = {
  "001": "GUJ",
  "013": "ENG",
  "014": "MATH",
  "14": "MATH",
  "015": "SCI",
  "15": "SCI",
  "012": "SS",
  "12": "SS",
};

/**
 * Stable identity for matching ExamSubject ↔ ClassSubject / sheet defs.
 * Prevents SCI↔15 / SS↔12 recreate+delete that wiped Std 10 marks.
 */
export function subjectIdentityKey(
  code?: string | null,
  name?: string | null,
): string | null {
  const c = String(code || "").trim().toUpperCase();
  const n = foldSubjectName(String(name || ""));
  if (!c && !n) return null;

  if (BOARD_CODE_TO_IDENTITY[c]) return BOARD_CODE_TO_IDENTITY[c];
  if (c === "GUJ" || n.includes("ગુજરાતી") || n === "gujarati") return "GUJ";
  if (c === "ENG" || n.includes("અંગ્રેજી") || n === "english") return "ENG";
  if (c === "MATH" || n.includes("ગણિત") || n.startsWith("math")) return "MATH";
  // SS before SCI — "સામાજિક વિજ્ઞાન" contains વિજ્ઞાન
  if (
    c === "SS" ||
    n.includes("સામાજિક") ||
    n.includes("સામાજીક") ||
    n.includes("socialscience") ||
    n.includes("સા.વિજ્ઞાન") ||
    n.includes("સાવિજ્ઞાન")
  ) {
    return "SS";
  }
  if (
    c === "SCI" ||
    n.includes("વિજ્ઞાનઅનેટેક્નોલોજી") ||
    n.includes("scienceandtechnology") ||
    (n.includes("વિજ્ઞાન") && !n.includes("સામાજ")) ||
    n === "science" ||
    n === "sci"
  ) {
    return "SCI";
  }
  if (c === "HIN" || n.includes("હિન્દી") || n === "hindi") return "HIN";
  if (c === "SAN" || n.includes("સંસ્કૃત") || n === "sanskrit") return "SAN";
  if (c === "COMP" || n.includes("કોમ્પ્યુટર") || n.includes("કમ્પ્યુટર") || n.includes("computer")) {
    return "COMP";
  }
  if (c === "PE" || c === "PT" || n.includes("શારીરિક") || n.includes("શાશિક્ષણ") || n.includes("physical")) {
    return "PE";
  }
  if (c === "ART" || n.includes("ચિત્ર")) return "ART";
  if (c === "GK" || n.includes("સામાન્યજ્ઞાન") || n === "gk") return "GK";
  if (c === "ENV" || n.includes("પર્યાવરણ")) return "ENV";
  return c || null;
}

export function subjectsShareIdentity(
  a: { code?: string | null; name?: string | null },
  b: { code?: string | null; name?: string | null },
): boolean {
  const ka = subjectIdentityKey(a.code, a.name);
  const kb = subjectIdentityKey(b.code, b.name);
  return Boolean(ka && kb && ka === kb);
}

function subjectNamesMatch(def: MarksSheetSubjectDef, name: string, code: string) {
  if (subjectsShareIdentity(def, { code, name })) return true;
  const aliases = EXAM_SUBJECT_ALIASES[def.code] || EXAM_SUBJECT_ALIASES[subjectIdentityKey(def.code, def.name) || ""];
  if (!aliases) return false;
  const folded = new Set(aliases.map(foldSubjectName));
  return folded.has(foldSubjectName(name)) || folded.has(foldSubjectName(code));
}

/** Match sheet/class subject def to an exam subject row (board code or alias safe). */
export function matchExamSubject<T extends { id: string; name: string; code: string | null }>(
  def: MarksSheetSubjectDef,
  examSubjects: T[],
): T | null {
  return (
    examSubjects.find((s) => s.code === def.code) ||
    examSubjects.find((s) => s.name === def.name) ||
    examSubjects.find((s) => subjectsShareIdentity(def, s)) ||
    null
  );
}

/**
 * Computer is part of secondary (9–10) and Songadh upper-primary (6–8).
 * Higher secondary Arts/Commerce (11–12) does not offer Computer.
 */
export function standardAllowsComputerSubject(standard?: string | null): boolean {
  const std = String(standard || "")
    .trim()
    .replace(/^0+/, "")
    .toLowerCase();
  if (!std) return true;
  if (std === "11" || std === "12") return false;
  return true;
}

/**
 * When a Computer-only exam is applied, ensure the class has COMP as a
 * numeric subject so paper/internal marks can be entered separately.
 * No-op for standards 11–12 (HS Arts/Commerce).
 */
export async function ensureComputerSubjectNumeric(
  classId: string,
  options?: { maxMarks?: number; standard?: string | null },
): Promise<boolean> {
  let standard = options?.standard ?? null;
  if (standard == null) {
    const cls = await prisma.schoolClass.findUnique({
      where: { id: classId },
      select: { standard: true },
    });
    standard = cls?.standard ?? null;
  }
  if (!standardAllowsComputerSubject(standard)) return false;

  const maxMarks = Math.max(1, Number(options?.maxMarks) || 100);
  const existing = await listClassSubjects(classId);
  const found =
    existing.find((s) => s.code.toUpperCase() === "COMP") ||
    existing.find((s) => /કોમ્પ્યુટર|કમ્પ્યુટર|computer|ict/i.test(s.name));

  if (!found) {
    const order = existing.reduce((max, s) => Math.max(max, s.sortOrder), -1) + 1;
    await prisma.classSubject.create({
      data: {
        classId,
        name: "કોમ્પ્યુટર",
        code: "COMP",
        shortName: "કોમ્પ",
        type: "numeric",
        maxMarks,
        sortOrder: order,
        isActive: true,
      },
    });
    return true;
  }

  if (
    found.code !== "COMP" ||
    found.type !== "numeric" ||
    !found.isActive ||
    (found.maxMarks || 0) <= 0
  ) {
    await prisma.classSubject.update({
      where: { id: found.id },
      data: {
        code: "COMP",
        type: "numeric",
        maxMarks: found.maxMarks > 0 ? found.maxMarks : maxMarks,
        isActive: true,
        name: found.name || "કોમ્પ્યુટર",
        shortName: found.shortName || "કોમ્પ",
      },
    });
    return true;
  }

  return false;
}

function isStd10LanguageCode(code?: string | null): boolean {
  const c = String(code || "").trim().toUpperCase();
  return c === "HIN" || c === "SAN";
}

function isStd10LanguageSubject(code?: string | null, name?: string | null): boolean {
  if (isStd10LanguageCode(code)) return true;
  return /હિન્દી|hindi|સંસ્કૃત|sanskrit/i.test(String(name || ""));
}

function std10LanguageDef(keepCode: "HIN" | "SAN"): MarksSheetSubjectDef {
  return keepCode === "SAN"
    ? { name: "સંસ્કૃત", shortName: "સં", type: "numeric", code: "SAN" }
    : { name: "હિન્દી", shortName: "હિ", type: "numeric", code: "HIN" };
}

/**
 * Preserve Std 10 Hindi↔Sanskrit marks: rename or move ExamResult rows
 * instead of deleteMany when the elective language changes for a section.
 */
export async function rematerializeStd10LanguageExamSubject(
  examId: string,
  keepCode: "HIN" | "SAN",
): Promise<void> {
  const dropCode = keepCode === "SAN" ? "HIN" : "SAN";
  const keepDef = std10LanguageDef(keepCode);
  const subjects = await prisma.examSubject.findMany({ where: { examId } });
  const keepSubs = subjects.filter((s) => {
    const c = String(s.code || "").trim().toUpperCase();
    return c === keepCode || (c !== dropCode && isStd10LanguageSubject(c, s.name) &&
      ((keepCode === "SAN" && /સંસ્કૃત|sanskrit/i.test(s.name)) ||
        (keepCode === "HIN" && /હિન્દી|hindi/i.test(s.name))));
  });
  const dropSubs = subjects.filter((s) => {
    const c = String(s.code || "").trim().toUpperCase();
    if (keepSubs.some((k) => k.id === s.id)) return false;
    return c === dropCode || isStd10LanguageSubject(c, s.name);
  });

  let keep = keepSubs[0] || null;

  // No keep row yet — rename first drop row in place (keeps subjectId + marks).
  if (!keep && dropSubs[0]) {
    keep = await prisma.examSubject.update({
      where: { id: dropSubs[0].id },
      data: {
        code: keepDef.code,
        name: keepDef.name,
        maxMarks: dropSubs[0].maxMarks > 0 ? dropSubs[0].maxMarks : 80,
      },
    });
    dropSubs.shift();
  }

  if (!keep) return;

  // Ensure keep row has correct label/code.
  if (keep.code !== keepDef.code || keep.name !== keepDef.name) {
    keep = await prisma.examSubject.update({
      where: { id: keep.id },
      data: { code: keepDef.code, name: keepDef.name },
    });
  }

  for (const drop of dropSubs) {
    const dropResults = await prisma.examResult.findMany({
      where: { examId, subjectId: drop.id },
    });
    for (const r of dropResults) {
      const existing = await prisma.examResult.findFirst({
        where: { examId, studentId: r.studentId, subjectId: keep.id },
      });
      const dropHasMarks =
        r.marksObtained != null ||
        Boolean(r.remarks) ||
        r.isAbsent ||
        (r.achievementMarks ?? 0) > 0 ||
        (r.graceMarks ?? 0) > 0;
      if (!existing) {
        await prisma.examResult.update({
          where: { id: r.id },
          data: { subjectId: keep.id },
        });
        continue;
      }
      const keepHasMarks =
        existing.marksObtained != null ||
        Boolean(existing.remarks) ||
        existing.isAbsent ||
        (existing.achievementMarks ?? 0) > 0 ||
        (existing.graceMarks ?? 0) > 0;
      if (dropHasMarks && !keepHasMarks) {
        await prisma.examResult.update({
          where: { id: existing.id },
          data: {
            marksObtained: r.marksObtained,
            remarks: r.remarks,
            grade: r.grade,
            isAbsent: r.isAbsent,
            achievementMarks: r.achievementMarks,
            graceMarks: r.graceMarks,
          },
        });
      }
      await prisma.examResult.delete({ where: { id: r.id } });
    }
    await prisma.examSubject.delete({ where: { id: drop.id } });
  }
}

/** Remove exam subjects that are not in the active class sheet (used for HS cleanup). */
export async function pruneExamSubjectsNotInConfig(
  examId: string,
  configSubjects: MarksSheetSubjectDef[],
  options?: { force?: boolean },
) {
  const force = Boolean(options?.force);
  const keepCodes = new Set(
    configSubjects.map((s) => s.code.trim().toUpperCase()).filter(Boolean),
  );
  const keepNames = new Set(configSubjects.map((s) => s.name.trim()).filter(Boolean));

  // Std 10 elective ONLY: migrate HIN↔SAN marks when Hindi and Sanskrit are mutually exclusive
  // (never when both HIN and SAN/SANS exist, e.g. Std 6–8, and never outside Std 10).
  const hasHin = keepCodes.has("HIN");
  const hasSan = keepCodes.has("SAN") || keepCodes.has("SANS");
  if (hasHin !== hasSan) {
    const examRow = await prisma.exam.findUnique({
      where: { id: examId },
      select: { standard: true },
    });
    const examStd = String(examRow?.standard || "").trim().replace(/^0+/, "");
    if (examStd === "10") {
      await rematerializeStd10LanguageExamSubject(examId, hasSan ? "SAN" : "HIN");
    }
  }

  const existing = await prisma.examSubject.findMany({ where: { examId } });
  const keepIdentity = new Set(
    configSubjects
      .map((s) => subjectIdentityKey(s.code, s.name))
      .filter((k): k is string => Boolean(k)),
  );
  const keepByIdentity = new Map<string, (typeof existing)[number]>();
  for (const s of existing) {
    const key = subjectIdentityKey(s.code, s.name);
    if (!key || !keepIdentity.has(key)) continue;
    if (!keepByIdentity.has(key)) keepByIdentity.set(key, s);
  }

  const toRemove = existing.filter((s) => {
    const code = String(s.code || "").trim().toUpperCase();
    const name = String(s.name || "").trim();
    if (code && keepCodes.has(code)) return false;
    if (name && keepNames.has(name)) return false;
    const key = subjectIdentityKey(s.code, s.name);
    // Same subject under board code vs SCI/SS/GUJ — keep, sync will rename.
    if (key && keepIdentity.has(key)) return false;
    // Always drop Computer on prune when not in config
    if (code === "COMP" || /કોમ્પ્યુટર|કમ્પ્યુટર|computer|ict/i.test(name)) return true;
    // Drop stock Arts extras that don't belong on this class sheet
    return true;
  });
  for (const sub of toRemove) {
    // Language rows should already be rematerialized; never wipe remaining elective marks.
    if (isStd10LanguageSubject(sub.code, sub.name)) {
      continue;
    }
    const key = subjectIdentityKey(sub.code, sub.name);
    const keep = key ? keepByIdentity.get(key) : null;
    if (keep && keep.id !== sub.id) {
      // Migrate marks onto the kept identity row, then drop duplicate.
      const dropResults = await prisma.examResult.findMany({
        where: { examId, subjectId: sub.id },
      });
      for (const r of dropResults) {
        const existingRow = await prisma.examResult.findFirst({
          where: { examId, studentId: r.studentId, subjectId: keep.id },
        });
        if (!existingRow) {
          await prisma.examResult.update({
            where: { id: r.id },
            data: { subjectId: keep.id },
          });
          continue;
        }
        const dropHas =
          r.marksObtained != null ||
          Boolean(r.remarks) ||
          r.isAbsent ||
          Number(r.achievementMarks) > 0 ||
          Number(r.graceMarks) > 0;
        const keepHas =
          existingRow.marksObtained != null ||
          Boolean(existingRow.remarks) ||
          existingRow.isAbsent ||
          Number(existingRow.achievementMarks) > 0 ||
          Number(existingRow.graceMarks) > 0;
        if (dropHas && !keepHas) {
          await prisma.examResult.update({
            where: { id: existingRow.id },
            data: {
              marksObtained: r.marksObtained,
              remarks: r.remarks,
              grade: r.grade,
              isAbsent: r.isAbsent,
              achievementMarks: r.achievementMarks,
              graceMarks: r.graceMarks,
            },
          });
        }
        await prisma.examResult.delete({ where: { id: r.id } });
      }
      await prisma.examSubject.delete({ where: { id: sub.id } });
      continue;
    }

    // Safety: keep marked orphans unless caller force-pruned (class subject replace).
    if (!force) {
      const marked = await prisma.examResult.count({
        where: {
          subjectId: sub.id,
          OR: [
            { remarks: { not: null } },
            { isAbsent: true },
            { achievementMarks: { gt: 0 } },
            { graceMarks: { gt: 0 } },
          ],
        },
      });
      if (marked > 0) {
        continue;
      }
    }
    await prisma.examResult.deleteMany({ where: { subjectId: sub.id } });
    await prisma.examSubject.delete({ where: { id: sub.id } });
  }
  return toRemove.length;
}

export async function syncExamSubjects(
  examId: string,
  configSubjects: MarksSheetSubjectDef[],
  defaultNumericMax = 100,
) {
  const existing = await prisma.examSubject.findMany({
    where: { examId },
    orderBy: { sortOrder: "asc" },
  });

  const byCode = new Map(existing.map((s) => [s.code || s.name, s]));
  const byName = new Map(existing.map((s) => [s.name, s]));
  const used = new Set<string>();

  const configCodes = new Set(configSubjects.map((s) => s.code.trim().toUpperCase()));
  const allowStd10LangSwap =
    configCodes.has("HIN") !== (configCodes.has("SAN") || configCodes.has("SANS"));

  for (let i = 0; i < configSubjects.length; i++) {
    const def = configSubjects[i]!;
    const aliasHit = existing.find(
      (s) => !used.has(s.id) && subjectNamesMatch(def, s.name, s.code || ""),
    );
    const identityHit = existing.find(
      (s) => !used.has(s.id) && subjectsShareIdentity(def, s),
    );
    // Std 10: reuse the other language row in place so marks stay on same subjectId.
    const langSwapHit =
      allowStd10LangSwap && isStd10LanguageCode(def.code)
        ? existing.find(
            (s) =>
              !used.has(s.id) &&
              isStd10LanguageSubject(s.code, s.name) &&
              String(s.code || "").trim().toUpperCase() !== def.code.trim().toUpperCase(),
          )
        : null;
    // Prefer exam-scheme max only for real paper schemes (e.g. Std 10 → 80).
    // Never let a year-sum default (First+Second=200) overwrite class subject 100.
    const schemeLooksLikeYearSum =
      defaultNumericMax > 100 &&
      (def.maxMarks == null || def.maxMarks === 100) &&
      defaultNumericMax % 100 === 0;
    const nextMax =
      def.type === "grade"
        ? 0
        : schemeLooksLikeYearSum
          ? def.maxMarks ?? 100
          : defaultNumericMax > 0 &&
              defaultNumericMax !== 100 &&
              (def.maxMarks == null || def.maxMarks === 100)
            ? defaultNumericMax
            : (def.maxMarks ?? defaultNumericMax);
    const found =
      [byCode.get(def.code), byName.get(def.name), identityHit, aliasHit, langSwapHit].find(
        (s): s is NonNullable<typeof s> => {
          if (!s) return false;
          return !used.has(s.id);
        },
      ) ?? null;
    if (found) used.add(found.id);
    if (!found) {
      await prisma.examSubject.create({
        data: {
          examId,
          name: def.name,
          code: def.code,
          maxMarks: nextMax,
          sortOrder: i,
        },
      });
    } else if (
      found.sortOrder !== i ||
      found.code !== def.code ||
      found.name !== def.name ||
      found.maxMarks !== nextMax
    ) {
      await prisma.examSubject.update({
        where: { id: found.id },
        data: {
          sortOrder: i,
          code: def.code,
          name: def.name,
          maxMarks: nextMax,
        },
      });
    }
  }

  return prisma.examSubject.findMany({
    where: { examId },
    orderBy: { sortOrder: "asc" },
  });
}

export async function ensureClassExam(
  schoolId: string,
  schoolClass: SchoolClassRef,
  options?: { reopeningDate?: string | null },
) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { code: true, udiseCode: true },
  });
  const schoolCode = (school?.code || school?.udiseCode || "").trim();
  const normalizedStd = String(schoolClass.standard || "").trim().replace(/^0+/, "");
  const primary403 = schoolCode === "24261004403";
  const upperPrimaryResult = schoolCode === "24261004404";
  // Never auto-inject COMP onto 403 બાલવાટિકા / ધો.1–2 — only managed subjects.
  const skipAutoComputer =
    primary403 &&
    (normalizedStd === "1" ||
      normalizedStd === "2" ||
      /^balvatika$/i.test(String(schoolClass.standard || "").trim()) ||
      String(schoolClass.standard || "").includes("બાલવાટિકા"));
  if (!skipAutoComputer) {
    await ensureComputerSubjectNumeric(schoolClass.id, {
      standard: schoolClass.standard,
    });
  }

  const sheetConfig = await getClassMarksSheetConfig(
    schoolClass.id,
    schoolClass.standard,
    schoolClass.stream,
    schoolId,
  );

  const songadhHs1112 =
    schoolCode === SONGADH_HS_SCHOOL_CODE &&
    ["11", "12"].includes(normalizedStd);
  const isStd9 = !upperPrimaryResult && normalizedStd === "9";
  const isStd10 = !upperPrimaryResult && normalizedStd === "10";
  const starterMeta = upperPrimaryResult
    ? upperPrimaryResultTermMeta()
    : songadhHs1112
      ? songadhHs1112TermMeta()
      : isStd9
        ? secondaryStd9TermMeta()
        : isStd10
          ? secondaryStd10TermMeta()
          : defaultExamTermMeta(2);
  const starterPassingMarks = isStd9 ? 17 : isStd10 ? 26 : 33;

  const matchingExams = await prisma.exam.findMany({
    where: {
      schoolId,
      standard: schoolClass.standard,
      section: schoolClass.section,
      academicYear: schoolClass.academicYear,
      examType: "Annual",
    },
    select: {
      id: true,
      _count: { select: { results: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  const pickedExam =
    matchingExams.find((e) => e._count.results > 0) || matchingExams[0] || null;
  let exam = pickedExam
    ? await prisma.exam.findFirst({
        where: { id: pickedExam.id },
        include: { subjects: { orderBy: { sortOrder: "asc" } } },
      })
    : null;

  if (!exam) {
    const starterNumericMax = resolveExamSubjectMaxMarks(starterMeta);
    exam = await prisma.exam.create({
      data: {
        schoolId,
        name: resultSessionName(schoolClass.standard, schoolClass.academicYear),
        examType: "Annual",
        academicYear: schoolClass.academicYear,
        standard: schoolClass.standard,
        section: schoolClass.section,
        term: "Annual",
        maxMarks: sheetConfig.subjects.reduce(
          (sum, s) =>
            sum + (s.type === "grade" ? 0 : s.maxMarks ?? starterNumericMax),
          0,
        ),
        passingMarks: starterPassingMarks,
        reopeningDate: options?.reopeningDate || null,
        termMeta: serializeExamTermMeta(starterMeta),
        subjects: {
          create: sheetConfig.subjects.map((s, i) => ({
            name: s.name,
            code: s.code,
            maxMarks: s.type === "grade" ? 0 : s.maxMarks ?? starterNumericMax,
            sortOrder: i,
          })),
        },
      },
      include: { subjects: { orderBy: { sortOrder: "asc" } } },
    });
  } else {
    const currentMeta = parseExamTermMeta(exam.termMeta);
    const activeNumericMax = resolveExamSubjectMaxMarks(currentMeta);
    await syncExamSubjects(exam.id, sheetConfig.subjects, activeNumericMax);
    // Always drop exam subjects that are not on this class sheet.
    await pruneExamSubjectsNotInConfig(exam.id, sheetConfig.subjects);
    exam = await prisma.exam.findFirst({
      where: { id: exam.id },
      include: { subjects: { orderBy: { sortOrder: "asc" } } },
    });
  }

  if (!exam) throw new Error("Failed to ensure class exam");

  if (upperPrimaryResult && isReplaceableUpperPrimaryMeta(parseExamTermMeta(exam.termMeta))) {
    const entered = await prisma.examResult.count({ where: { examId: exam.id } });
    if (entered === 0) {
      const currentMeta = parseExamTermMeta(exam.termMeta);
      const nextMeta = {
        ...upperPrimaryResultTermMeta(),
        ...(currentMeta.termAttendance ? { termAttendance: currentMeta.termAttendance } : {}),
      };
      await syncExamSubjects(
        exam.id,
        sheetConfig.subjects,
        resolveExamSubjectMaxMarks(nextMeta),
      );
      await prisma.exam.update({
        where: { id: exam.id },
        data: { termMeta: serializeExamTermMeta(nextMeta) },
      });
      exam = await prisma.exam.findFirst({
        where: { id: exam.id },
        include: { subjects: { orderBy: { sortOrder: "asc" } } },
      });
    }
  }

  // 24261004404: each exam is /100 — repair any ExamSubject still stuck at year-sum 200.
  if (upperPrimaryResult && exam) {
    const perExamMax = resolveExamSubjectMaxMarks(parseExamTermMeta(exam.termMeta)) || 100;
    const classMaxByCode = new Map(
      sheetConfig.subjects
        .filter((s) => s.type !== "grade")
        .map((s) => [s.code.trim().toUpperCase(), s.maxMarks ?? perExamMax]),
    );
    const classMaxByName = new Map(
      sheetConfig.subjects
        .filter((s) => s.type !== "grade")
        .map((s) => [s.name.trim(), s.maxMarks ?? perExamMax]),
    );
    let repaired = false;
    for (const sub of exam.subjects || []) {
      if (!sub.maxMarks || sub.maxMarks <= 0) continue;
      const want =
        (sub.code
          ? classMaxByCode.get(String(sub.code).trim().toUpperCase())
          : undefined) ??
        classMaxByName.get(String(sub.name || "").trim()) ??
        perExamMax;
      // Year-sum leftovers (200/300) or any max above a sane per-exam ceiling.
      if (sub.maxMarks !== want && (sub.maxMarks > want || sub.maxMarks >= 200)) {
        await prisma.examSubject.update({
          where: { id: sub.id },
          data: { maxMarks: want },
        });
        repaired = true;
      }
    }
    if (repaired) {
      exam = await prisma.exam.findFirst({
        where: { id: exam.id },
        include: { subjects: { orderBy: { sortOrder: "asc" } } },
      });
    }
  }

  // Std 9 → /50 pass 17; Std 10 → /80 pass 26 (print + entry must match).
  if ((isStd9 || isStd10) && exam) {
    const currentMeta = parseExamTermMeta(exam.termMeta);
    const nextMeta = isStd9 ? secondaryStd9TermMeta() : secondaryStd10TermMeta();
    const nextNumericMax = resolveExamSubjectMaxMarks(nextMeta);
    const expectedPass = isStd9 ? 17 : 26;
    const currentMax = resolveExamSubjectMaxMarks(currentMeta);
    const subjectsWrongMax = (exam.subjects || []).some(
      (s) => s.maxMarks > 0 && s.maxMarks !== nextNumericMax,
    );
    const needsScheme =
      currentMax !== nextNumericMax ||
      exam.passingMarks !== expectedPass ||
      subjectsWrongMax ||
      currentMeta.terms.every((t) => t.passMarks == null);
    if (needsScheme) {
      await syncExamSubjects(exam.id, sheetConfig.subjects, nextNumericMax);
      const numericCount = sheetConfig.subjects.filter((s) => s.type !== "grade").length;
      await prisma.exam.update({
        where: { id: exam.id },
        data: {
          termMeta: serializeExamTermMeta(nextMeta),
          passingMarks: expectedPass,
          maxMarks: numericCount * nextNumericMax,
        },
      });
      exam = await prisma.exam.findFirst({
        where: { id: exam.id },
        include: { subjects: { orderBy: { sortOrder: "asc" } } },
      });
    }
  }

  if (songadhHs1112 && exam) {
    const currentMeta = parseExamTermMeta(exam.termMeta);
    if (isReplaceableSongadhHsMeta(currentMeta)) {
      const entered = await prisma.examResult.count({ where: { examId: exam.id } });
      if (entered === 0) {
        await prisma.exam.update({
          where: { id: exam.id },
          data: { termMeta: serializeExamTermMeta(songadhHs1112TermMeta()) },
        });
        exam = await prisma.exam.findFirst({
          where: { id: exam.id },
          include: { subjects: { orderBy: { sortOrder: "asc" } } },
        });
      }
    } else {
      // Keep existing mid keys; ensure annual has આંતરિક 20 for the physical sheet
      const fin = currentMeta.terms.find((t) => t.role === "final");
      if (fin && (fin.internalMax ?? 0) <= 0) {
        const patched = {
          ...currentMeta,
          terms: currentMeta.terms.map((t) =>
            t.role === "final"
              ? {
                  ...t,
                  internalMax: 20,
                  totalMax: (Number(t.maxMarks) || 80) + 20,
                  marksDisplay: "split" as const,
                  labelGu: "વાર્ષિક",
                  labelEn: t.labelEn || "Annual Exam",
                }
              : t,
          ),
        };
        await prisma.exam.update({
          where: { id: exam.id },
          data: { termMeta: serializeExamTermMeta(patched) },
        });
        exam = await prisma.exam.findFirst({
          where: { id: exam.id },
          include: { subjects: { orderBy: { sortOrder: "asc" } } },
        });
      }
    }
  }

  if (!exam) throw new Error("Failed to ensure class exam");

  const meta = parseExamTermMeta(exam.termMeta);
  const sheetWithTerms = filterMarksSheetExamRowsForSchool(
    applyTermMetaToSheetConfig(sheetConfig, meta),
    { schoolCode: schoolCode || null, standard: schoolClass.standard },
  );

  return { exam, sheetConfig: sheetWithTerms };
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "_");
}

export async function replaceClassSubjects(
  classId: string,
  schoolId: string,
  inputs: ClassSubjectInput[],
  syncExam = true,
): Promise<ClassSubjectRecord[]> {
  const schoolClass = await prisma.schoolClass.findFirst({
    where: { id: classId, schoolId },
  });
  if (!schoolClass) throw new Error("Class not found");

  const cleaned = inputs.map((s, i) => ({
    name: String(s.name || "").trim(),
    code: normalizeCode(String(s.code || "")),
    shortName: String(s.shortName || "").trim(),
    type: s.type === "grade" ? "grade" : "numeric",
    maxMarks: s.type === "grade" ? 0 : Math.max(0, Number(s.maxMarks) || 100),
    sortOrder: s.sortOrder ?? i,
    isActive: s.isActive !== false,
  }));

  if (!cleaned.length) throw new Error("At least one subject required");
  if (cleaned.some((s) => !s.name || !s.code)) {
    throw new Error("Each subject needs name and code");
  }

  const codes = cleaned.map((s) => s.code);
  if (new Set(codes).size !== codes.length) {
    throw new Error("Duplicate subject codes");
  }

  await prisma.$transaction(async (tx) => {
    await tx.classSubject.deleteMany({ where: { classId } });
    await tx.classSubject.createMany({
      data: cleaned.map((s) => ({
        classId,
        name: s.name,
        code: s.code,
        shortName: s.shortName || s.name.slice(0, 2),
        type: s.type,
        maxMarks: s.maxMarks,
        sortOrder: s.sortOrder,
        isActive: s.isActive,
      })),
    });
  });

  if (syncExam) {
    const { exam, sheetConfig } = await ensureClassExam(schoolId, schoolClass);
    // Class subject list is source of truth — remove leftover exam subjects even if old marks exist.
    await pruneExamSubjectsNotInConfig(exam.id, sheetConfig.subjects, {
      force: true,
    });
  }

  return listClassSubjects(classId);
}

export async function resetClassSubjectsToDefaults(
  classId: string,
  schoolId: string,
): Promise<ClassSubjectRecord[]> {
  const schoolClass = await prisma.schoolClass.findFirst({
    where: { id: classId, schoolId },
  });
  if (!schoolClass) throw new Error("Class not found");

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { code: true, udiseCode: true },
  });
  const schoolCode = (school?.code || school?.udiseCode || "").trim() || null;

  await prisma.classSubject.deleteMany({ where: { classId } });
  const subjects = await seedClassSubjects(
    classId,
    schoolClass.standard,
    schoolClass.stream,
    schoolCode,
    schoolClass.section,
  );
  await ensureClassExam(schoolId, schoolClass);
  return subjects;
}
