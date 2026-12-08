import {
  getMarksSheetConfig,
  parseTermRemarks,
  serializeTermRemarks,
  type MarksSheetConfig,
  type MarksSheetExamRowDef,
  type MarksSheetSubjectDef,
  type MarksSheetTermData,
} from "@/lib/results/marks-sheet-config";
import { requiredMarksForTotal, type ExamRules } from "@/lib/results/exam-rules";

/** Any unique term id — mid1/mid2/final or custom_* */
export type ExamTermKey = string;
export type ExamTermRole = "component" | "final";
/** `computer` = this exam is only for Computer; result card still uses the same Computer column. */
export type ExamSubjectScope = "all" | "computer";
/**
 * How marks appear on entry + result cards for this exam:
 * - `split`  → paper and internal shown separately (e.g. 80 + 20)
 * - `total`  → only combined total shown (e.g. out of 100)
 * - `paper`  → paper only; internal hidden
 */
export type MarksDisplayMode = "split" | "total" | "paper";

/** @deprecated Prefer counting active component terms */
export type MidExamCount = number;

export interface ExamTermDef {
  key: ExamTermKey;
  labelEn: string;
  labelGu: string;
  /** Storage key: first|second|third|annual|or custom id */
  fieldKey: string;
  role: ExamTermRole;
  /** Declared total out-of; must equal paper + teacher/internal */
  totalMax: number;
  /** Written paper out-of */
  maxMarks: number;
  /** Teacher/internal assessment out-of for this exam */
  internalMax?: number;
  /** How paper/internal show on marks entry and result print */
  marksDisplay?: MarksDisplayMode;
  /** Minimum marks needed to pass this exam out of entry max (e.g. 17/50, 26/80, 33/100). */
  passMarks?: number;
  /**
   * If > 0, this exam ALSO includes Computer with this separate out-of
   * (e.g. subjects /100, Computer /50 on the same Exam 1).
   */
  computerOutOf?: number;
  /** Default all subjects. `computer` limits marks entry to Computer only (legacy). */
  subjectScope?: ExamSubjectScope;
  published: boolean;
  publishedAt: string | null;
  locked: boolean;
  examDate: string | null;
  createdById?: string | null;
  createdByName?: string | null;
  createdAt?: string | null;
}

export function normalizeMarksDisplay(
  value: unknown,
  internalMax = 0,
): MarksDisplayMode {
  if (value === "split" || value === "total" || value === "paper") return value;
  return internalMax > 0 ? "split" : "paper";
}

export function resolveMarksDisplay(term: Pick<ExamTermDef, "marksDisplay" | "internalMax">): MarksDisplayMode {
  return normalizeMarksDisplay(term.marksDisplay, term.internalMax ?? 0);
}

/** Enter / show a separate internal marks column */
export function termShowsInternalSplit(
  term: Pick<ExamTermDef, "marksDisplay" | "internalMax">,
): boolean {
  return resolveMarksDisplay(term) === "split" && (term.internalMax ?? 0) > 0;
}

/** Result card / print shows only one combined number out of totalMax */
export function termShowsCombinedTotal(
  term: Pick<ExamTermDef, "marksDisplay" | "internalMax">,
): boolean {
  return resolveMarksDisplay(term) === "total";
}

/** Single entry field out of totalMax (combined), not paper+internal */
export function termEntryAsTotal(
  term: Pick<ExamTermDef, "marksDisplay" | "internalMax" | "totalMax" | "maxMarks">,
): boolean {
  return resolveMarksDisplay(term) === "total";
}

export function termEntryMax(
  term: Pick<ExamTermDef, "marksDisplay" | "internalMax" | "totalMax" | "maxMarks">,
): number {
  if (termEntryAsTotal(term)) {
    return Math.max(
      0,
      Number(term.totalMax) ||
        (Number(term.maxMarks) || 0) + (Number(term.internalMax) || 0),
    );
  }
  return Math.max(0, Number(term.maxMarks) || 0);
}

export function normalizePassMarks(raw: unknown, outOf: number): number | undefined {
  if (raw === null || raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const rounded = Math.round(n * 10) / 10;
  return outOf > 0 ? Math.min(outOf, rounded) : rounded;
}

export function resolveTermPassMarks(
  term: Pick<ExamTermDef, "passMarks" | "marksDisplay" | "internalMax" | "totalMax" | "maxMarks">,
  rules?: ExamRules,
): number {
  const outOf = termEntryMax(term);
  const explicit = normalizePassMarks(term.passMarks, outOf);
  if (explicit != null) return explicit;
  return requiredMarksForTotal(outOf, rules);
}

export interface TermAttendanceRecord {
  /** Total working days in this exam term (હાજરી કુલ) */
  totalDays: number;
  /** Present days keyed by studentId (હાજર દિવસ) */
  students: Record<string, number>;
  updatedAt?: string | null;
}

export type ExamTermAttendanceMap = Record<string, TermAttendanceRecord>;

export interface ExamTermMeta {
  version: 2;
  /** Ordered list — components first, final last */
  terms: ExamTermDef[];
  /** Derived for older UI; component count */
  midExamCount: number;
  /** Optional per-term exam attendance (keyed by term.key or "annual") */
  termAttendance?: ExamTermAttendanceMap;
}

const LEGACY_FIELD: Record<string, string> = {
  mid1: "first",
  mid2: "second",
  mid3: "third",
  final: "annual",
};

function slugify(label: string): string {
  const base = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 24);
  return base || "exam";
}

export function makeTermKey(label: string, existing: string[]): string {
  const key = slugify(label);
  if (!existing.includes(key) && key !== "final" && key !== "internal")
    return key;
  let i = 2;
  while (existing.includes(`${key}_${i}`)) i++;
  return `${key}_${i}`;
}

function withStatus(
  partial: Omit<
    ExamTermDef,
    "published" | "publishedAt" | "locked" | "examDate"
  > &
    Partial<
      Pick<
        ExamTermDef,
        | "published"
        | "publishedAt"
        | "locked"
        | "examDate"
        | "createdById"
        | "createdByName"
        | "createdAt"
      >
    >,
): ExamTermDef {
  return {
    published: false,
    publishedAt: null,
    locked: false,
    examDate: null,
    createdById: partial.createdById ?? null,
    createdByName: partial.createdByName ?? null,
    createdAt: partial.createdAt ?? null,
    ...partial,
  };
}

export function createComponentTerm(opts: {
  key?: string;
  labelEn: string;
  labelGu?: string;
  maxMarks?: number;
  internalMax?: number;
  totalMax?: number;
  marksDisplay?: MarksDisplayMode;
  passMarks?: number;
  computerOutOf?: number;
  existingKeys?: string[];
  subjectScope?: ExamSubjectScope;
}): ExamTermDef {
  const existing = opts.existingKeys || [];
  const key = opts.key || makeTermKey(opts.labelEn, existing);
  const fieldKey = LEGACY_FIELD[key] || key;
  const internalMax = opts.internalMax ?? 0;
  const maxMarks = opts.maxMarks ?? 50;
  const totalMax = opts.totalMax ?? maxMarks + internalMax;
  const marksDisplay = normalizeMarksDisplay(opts.marksDisplay, internalMax);
  const outOf = marksDisplay === "total" ? totalMax : maxMarks;
  return withStatus({
    key,
    labelEn: opts.labelEn,
    labelGu: opts.labelGu || opts.labelEn,
    fieldKey,
    role: "component",
    maxMarks,
    internalMax,
    totalMax,
    marksDisplay,
    passMarks: normalizePassMarks(opts.passMarks, outOf),
    computerOutOf: Math.max(0, Number(opts.computerOutOf) || 0) || undefined,
    subjectScope: opts.subjectScope === "computer" ? "computer" : "all",
  });
}

export function createFinalTerm(opts?: {
  maxMarks?: number;
  internalMax?: number;
  totalMax?: number;
  marksDisplay?: MarksDisplayMode;
  passMarks?: number;
  computerOutOf?: number;
  labelEn?: string;
  labelGu?: string;
}): ExamTermDef {
  const maxMarks = opts?.maxMarks ?? 80;
  const internalMax = opts?.internalMax ?? 0;
  const totalMax = opts?.totalMax ?? maxMarks + internalMax;
  const marksDisplay = normalizeMarksDisplay(opts?.marksDisplay, internalMax);
  const outOf = marksDisplay === "total" ? totalMax : maxMarks;
  return withStatus({
    key: "final",
    labelEn: opts?.labelEn || "Final Exam",
    labelGu: opts?.labelGu || "અંતિમ પરીક્ષા",
    fieldKey: "annual",
    role: "final",
    maxMarks,
    internalMax,
    totalMax,
    marksDisplay,
    passMarks: normalizePassMarks(opts?.passMarks, outOf),
    computerOutOf: Math.max(0, Number(opts?.computerOutOf) || 0) || undefined,
  });
}

/**
 * School 24261004404 result scheme.
 * Each exam is out of 100 (paper only).
 * Legacy rows stored as 80 paper + 20 internal are folded together on read.
 */
export function upperPrimaryResultTermMeta(): ExamTermMeta {
  const pass = requiredMarksForTotal(100);
  return {
    version: 2,
    terms: [
      createComponentTerm({
        key: "mid1",
        labelEn: "First Exam",
        labelGu: "પ્રથમ પરીક્ષા",
        maxMarks: 100,
        internalMax: 0,
        totalMax: 100,
        marksDisplay: "paper",
        passMarks: pass,
      }),
      createFinalTerm({
        labelEn: "Second Exam",
        labelGu: "દ્વિતીય પરીક્ષા",
        maxMarks: 100,
        internalMax: 0,
        totalMax: 100,
        marksDisplay: "paper",
        passMarks: pass,
      }),
    ],
    midExamCount: 1,
  };
}

/**
 * Display-only fold (no DB write).
 * - No paper & no internal → blank
 * - Paper marks exist → paper + (internal if entered, else 0)
 * - Internal only (no paper yet) → show internal
 * Used for legacy 80+20 and any split term on result print.
 */
export function combineStoredTermMarks(
    paper: number | null | undefined,
  internal: number | null | undefined,
): number | null {
  const p =
    paper == null || !Number.isFinite(Number(paper))
      ? null
      : Number(paper);
  const i =
    internal == null || !Number.isFinite(Number(internal))
      ? null
      : Number(internal);
  if (p == null && i == null) return null;
  // Marks entered → manage internal on top of paper
  if (p != null) return p + (i ?? 0);
  return i;
}

function sameSplit(term: ExamTermDef, maxMarks: number, internalMax: number) {
  return (
    term.maxMarks === maxMarks &&
    (term.internalMax ?? 0) === internalMax &&
    (term.totalMax ?? maxMarks + internalMax) === maxMarks + internalMax
  );
}

/**
 * Stock / legacy defaults that should become paper-only /100
 * when this class has no saved marks yet.
 */
export function isReplaceableUpperPrimaryMeta(meta: ExamTermMeta): boolean {
  const stock = defaultExamTermMeta(2);
  if (
    meta.terms.length === stock.terms.length &&
    meta.terms.every((term, index) => {
      const base = stock.terms[index];
      return (
        !!base &&
        term.key === base.key &&
        term.role === base.role &&
        term.maxMarks === base.maxMarks &&
        (term.internalMax ?? 0) === (base.internalMax ?? 0)
      );
    })
  ) {
    return true;
  }

  // Previous upper-primary default: mid1 + final as 80+20
  if (meta.terms.length === 2) {
    const [first, final] = meta.terms;
    return (
      !!first &&
      !!final &&
      first.key === "mid1" &&
      first.role === "component" &&
      sameSplit(first, 80, 20) &&
      final.key === "final" &&
      final.role === "final" &&
      sameSplit(final, 80, 20)
    );
  }

  if (meta.terms.length !== 3) return false;
  const [first, second, final] = meta.terms;
  return (
    !!first &&
    !!second &&
    !!final &&
    first.key === "mid1" &&
    first.role === "component" &&
    sameSplit(first, 80, 20) &&
    second.key === "mid2" &&
    second.role === "component" &&
    sameSplit(second, 80, 20) &&
    final.key === "final" &&
    final.role === "final" &&
    sameSplit(final, 80, 20)
  );
}

/** Default: Mid1 + Mid2 + Final (most common) */
export function defaultExamTermMeta(
  midExamCount: MidExamCount = 2,
): ExamTermMeta {
  const count = Math.max(1, Math.min(12, Number(midExamCount) || 2));
  const components: ExamTermDef[] = [];
  for (let i = 1; i <= count; i++) {
    const key = `mid${i}`;
    components.push(
      createComponentTerm({
        key,
        labelEn: `Mid Exam ${i}`,
        labelGu:
          i === 1
            ? "પહેલી મધ્યમાં પરીક્ષા"
            : i === 2
              ? "બીજી મધ્યમાં પરીક્ષા"
              : `મધ્ય પરીક્ષા ${i}`,
        maxMarks: 50,
        existingKeys: components.map((c) => c.key),
      }),
    );
  }
  const terms = [...components, createFinalTerm()];
  return { version: 2, terms, midExamCount: components.length };
}

function normalizeFromLegacyRecord(parsed: {
  midExamCount?: unknown;
  terms?: Record<string, Partial<ExamTermDef>>;
}): ExamTermMeta {
  const n = Number(parsed.midExamCount);
  const count = n === 1 ? 1 : n === 3 ? 3 : n > 3 ? Math.min(12, n) : 2;
  const base = defaultExamTermMeta(count);
  const src = parsed.terms || {};
  for (const term of base.terms) {
    const patch = src[term.key];
    if (!patch) continue;
    Object.assign(term, {
      ...patch,
      key: term.key,
      role: term.role,
      fieldKey: term.fieldKey,
      totalMax:
        patch.totalMax ??
        (Number(patch.maxMarks ?? term.maxMarks) || 0) +
          (Number(patch.internalMax ?? term.internalMax) || 0),
    });
  }
  // Import any extra keys from legacy record (custom)
  for (const [key, patch] of Object.entries(src)) {
    if (base.terms.some((t) => t.key === key)) continue;
    if (!patch || key === "internal") continue;
    base.terms.splice(
      base.terms.length - 1,
      0,
      withStatus({
        key,
        labelEn: patch.labelEn || key,
        labelGu: patch.labelGu || patch.labelEn || key,
        fieldKey: patch.fieldKey || LEGACY_FIELD[key] || key,
        role: "component",
        maxMarks: Number(patch.maxMarks) || 50,
        internalMax: Math.max(0, Number(patch.internalMax) || 0),
        totalMax:
          Number(patch.totalMax) ||
          (Number(patch.maxMarks) || 50) +
            Math.max(0, Number(patch.internalMax) || 0),
        published: !!patch.published,
        publishedAt: patch.publishedAt ?? null,
        locked: !!patch.locked,
        examDate: patch.examDate ?? null,
        subjectScope: patch.subjectScope === "computer" ? "computer" : "all",
        marksDisplay: normalizeMarksDisplay(
          patch.marksDisplay,
          Math.max(0, Number(patch.internalMax) || 0),
        ),
      }),
    );
  }
  base.midExamCount = base.terms.filter((t) => t.role === "component").length;
  return base;
}

export function normalizeTermAttendanceMap(
  raw: unknown,
): ExamTermAttendanceMap | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: ExamTermAttendanceMap = {};
  for (const [termKey, entry] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = String(termKey || "").trim();
    if (!cleanKey || !entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const rawTotal = Number(obj.totalDays);
    const totalDays =
      Number.isFinite(rawTotal) && rawTotal >= 0
        ? Math.min(366, Math.round(rawTotal))
        : 0;
    const students: Record<string, number> = {};
    if (obj.students && typeof obj.students === "object" && !Array.isArray(obj.students)) {
      for (const [sid, val] of Object.entries(obj.students as Record<string, unknown>)) {
        const cleanSid = String(sid || "").trim();
        if (!cleanSid || val === null || val === undefined || val === "") continue;
        const n = Number(val);
        if (!Number.isFinite(n) || n < 0) continue;
        const clamped = totalDays > 0 ? Math.min(totalDays, Math.round(n)) : Math.round(n);
        students[cleanSid] = clamped;
      }
    }
    if (totalDays > 0 || Object.keys(students).length > 0) {
      out[cleanKey] = {
        totalDays,
        students,
        updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : null,
      };
    }
  }
  return Object.keys(out).length ? out : undefined;
}

export function parseExamTermMeta(raw?: string | null): ExamTermMeta {
  if (!raw) return defaultExamTermMeta(2);
  try {
    const parsed = JSON.parse(raw) as {
      version?: number;
      midExamCount?: unknown;
      terms?: ExamTermDef[] | Record<string, Partial<ExamTermDef>>;
      termAttendance?: unknown;
    };
    const termAttendance = normalizeTermAttendanceMap(parsed.termAttendance);

    if (Array.isArray(parsed.terms)) {
      const terms = parsed.terms
        .filter((t) => t && t.key)
        .map((t) => {
          const role: ExamTermRole =
            t.role === "final" || t.key === "final" ? "final" : "component";
          const internalMax = Math.max(0, Number(t.internalMax) || 0);
          const maxMarks = Math.max(0, Number(t.maxMarks) || 0);
          const totalMax = Math.max(
            0,
            Number(t.totalMax) || maxMarks + internalMax,
          );
          const marksDisplay = normalizeMarksDisplay(t.marksDisplay, internalMax);
          const outOf = marksDisplay === "total" ? totalMax : maxMarks;
          return withStatus({
            key: String(t.key),
            labelEn: t.labelEn || String(t.key),
            labelGu: t.labelGu || t.labelEn || String(t.key),
            fieldKey: t.fieldKey || LEGACY_FIELD[t.key] || String(t.key),
            role,
            maxMarks,
            internalMax,
            totalMax,
            marksDisplay,
            passMarks: normalizePassMarks(t.passMarks, outOf),
            computerOutOf: Math.max(0, Number(t.computerOutOf) || 0) || undefined,
            subjectScope:
              role === "final" || t.subjectScope !== "computer" ? "all" : "computer",
            published: !!t.published,
            publishedAt: t.publishedAt ?? null,
            locked: !!t.locked,
            examDate: t.examDate ?? null,
            createdById: t.createdById ?? null,
            createdByName: t.createdByName ?? null,
            createdAt: t.createdAt ?? null,
          });
        });

      // Ensure exactly one final at end
      const finals = terms.filter((t) => t.role === "final");
      const components = terms.filter((t) => t.role === "component");
      // Do NOT auto-inject a final — use exactly what was saved
      if (!finals.length && !components.length) {
        // Truly empty — nothing was saved yet
        const base = defaultExamTermMeta(2);
        return termAttendance ? { ...base, termAttendance } : base;
      }
      const ordered = finals.length
        ? [...components, finals[finals.length - 1]!]
        : components; // single-or-multi component only, no final
      return {
        version: 2,
        terms: ordered,
        midExamCount: components.length,
        ...(termAttendance ? { termAttendance } : {}),
      };
    }

    // Legacy Record shape
    if (parsed.terms && typeof parsed.terms === "object") {
      const legacy = normalizeFromLegacyRecord({
        midExamCount: parsed.midExamCount,
        terms: parsed.terms as Record<string, Partial<ExamTermDef>>,
      });
      return termAttendance ? { ...legacy, termAttendance } : legacy;
    }

    const fallback = defaultExamTermMeta(2);
    return termAttendance ? { ...fallback, termAttendance } : fallback;
  } catch {
    return defaultExamTermMeta(2);
  }
}

export function serializeExamTermMeta(meta: ExamTermMeta): string {
  const components = meta.terms.filter((t) => t.role === "component");
  const final = meta.terms.find((t) => t.role === "final");
  const termAttendance = normalizeTermAttendanceMap(meta.termAttendance);
  const normalized: ExamTermMeta = {
    version: 2,
    terms: final ? [...components, final] : components,
    midExamCount: components.length,
    ...(termAttendance ? { termAttendance } : {}),
  };
  return JSON.stringify(normalized);
}

export function getTerm(
  meta: ExamTermMeta,
  key: string,
): ExamTermDef | undefined {
  return meta.terms.find((t) => t.key === key);
}

export function activeExamTerms(meta: ExamTermMeta): ExamTermDef[] {
  return meta.terms;
}

export function componentTerms(meta: ExamTermMeta): ExamTermDef[] {
  return meta.terms.filter((t) => t.role === "component");
}

/** Semester rank by key/fieldKey — stored JSON order may list mid2 before mid1. */
export function semesterRank(term: ExamTermDef): number {
  const key = String(term.key || "").toLowerCase();
  const field = String(term.fieldKey || "").toLowerCase();
  if (key === "mid1" || field === "first") return 0;
  if (key === "mid2" || field === "second") return 1;
  if (key === "mid3" || field === "third") return 2;
  return 3;
}

/**
 * Component terms in semester order (પ્રથમ → દ્વિતીય → …).
 * Display code must use this — never assume stored order is sem1, sem2.
 */
export function orderedComponentTerms(meta: ExamTermMeta): ExamTermDef[] {
  return componentTerms(meta)
    .map((term, index) => ({ term, index }))
    .sort((a, b) => semesterRank(a.term) - semesterRank(b.term) || a.index - b.index)
    .map(({ term }) => term);
}

export function finalTerm(meta: ExamTermMeta): ExamTermDef {
  return meta.terms.find((t) => t.role === "final") || createFinalTerm();
}

export function isValidTermKey(term: string, meta: ExamTermMeta): boolean {
  return meta.terms.some((t) => t.key === term);
}

export function isComputerTerm(term: ExamTermDef): boolean {
  return term.subjectScope === "computer" && term.role !== "final";
}

export function isComputerSubject(code?: string | null, name?: string | null): boolean {
  const c = String(code || "").trim().toUpperCase();
  if (c === "COMP" || c === "ICT") return true;
  return /computer|કોમ્પ્યુટર|કમ્પ્યુટર|ict/i.test(String(name || ""));
}

/** Computer out-of attached on a normal exam (preferred model). */
export function termComputerOutOf(term: Pick<ExamTermDef, "computerOutOf">): number {
  return Math.max(0, Number(term.computerOutOf) || 0);
}

export function termIncludesComputer(term: Pick<ExamTermDef, "computerOutOf">): boolean {
  return termComputerOutOf(term) > 0;
}

export function generalTerms(meta: ExamTermMeta): ExamTermDef[] {
  return meta.terms.filter((term) => !isComputerTerm(term));
}

export function computerTerms(meta: ExamTermMeta): ExamTermDef[] {
  return meta.terms.filter((term) => isComputerTerm(term));
}

export function hasComputerExams(meta: ExamTermMeta): boolean {
  return computerTerms(meta).length > 0;
}

/** Any exam carries Computer (new computerOutOf OR legacy computer-only term). */
export function hasAnyComputerMarks(meta: ExamTermMeta): boolean {
  return (
    hasComputerExams(meta) ||
    meta.terms.some((term) => termIncludesComputer(term))
  );
}

export function resolveExamSubjectMaxMarks(
  meta: ExamTermMeta,
  code?: string | null,
  name?: string | null,
  fallback = 100,
): number {
  const computer = isComputerSubject(code, name);
  if (computer && hasComputerExams(meta)) {
    const compTotal = computerTermMaxFromMeta(meta);
    if (compTotal > 0) return compTotal;
  }
  const generals = generalTerms(meta);
  const fin = generals.find((t) => t.role === "final");
  if (computer && fin && termComputerOutOf(fin) > 0) {
    return termComputerOutOf(fin);
  }
  const active = fin || generals[0] || meta.terms[0];
  if (!active) return fallback;
  const outOf =
    Math.max(
      0,
      Number(active.totalMax) ||
        (Number(active.maxMarks) || 0) + (Number(active.internalMax) || 0),
    ) || 0;
  return outOf > 0 ? outOf : fallback;
}

export function resolveExamPassingMarks(
  meta: ExamTermMeta,
  rules?: ExamRules,
): number {
  const generals = generalTerms(meta);
  const active = generals.find((t) => t.role === "final") || generals[0] || meta.terms[0];
  if (!active) return requiredMarksForTotal(100, rules);
  return resolveTermPassMarks(active, rules);
}

export function termAllowsSubject(
  term: ExamTermDef,
  meta: ExamTermMeta,
  code?: string | null,
  name?: string | null,
): boolean {
  const computer = isComputerSubject(code, name);
  // Legacy: separate computer-only exam → only COMP
  if (isComputerTerm(term)) return computer;

  // COMP is a normal subject on general exams (paper + internal like others).
  // Only exclude COMP from general exams when a legacy computer-only term still exists.
  if (computer && hasComputerExams(meta)) return false;
  return true;
}

export function filterSubjectsForTerm<T extends {
  code?: string | null;
  name?: string | null;
  subjectCode?: string | null;
  subjectName?: string | null;
}>(
  subjects: T[],
  term: ExamTermDef,
  meta: ExamTermMeta,
): T[] {
  return subjects.filter((subject) =>
    termAllowsSubject(
      term,
      meta,
      subject.code || subject.subjectCode,
      subject.name || subject.subjectName,
    ),
  );
}

export function totalTermMaxFromMeta(meta: ExamTermMeta): number {
  let total = 0;
  for (const term of generalTerms(meta)) {
    total += Math.max(
      0,
      Number(term.totalMax) ||
        (Number(term.maxMarks) || 0) + (Number(term.internalMax) || 0),
    );
  }
  return total || 200;
}

export function computerTermMaxFromMeta(meta: ExamTermMeta): number {
  let total = 0;
  // Preferred: Computer out-of attached on each subject exam
  for (const term of generalTerms(meta)) {
    total += termComputerOutOf(term);
  }
  // Legacy: separate computer-only exams
  for (const term of computerTerms(meta)) {
    total += Math.max(
      0,
      Number(term.totalMax) ||
        (Number(term.maxMarks) || 0) + (Number(term.internalMax) || 0),
    );
  }
  return total;
}

/** Legacy-shaped breakdown for older callers; extras go into third+ via total */
export function termMaxBreakdown(meta: ExamTermMeta): {
  first: number;
  second: number;
  third: number;
  internal: number;
  annual: number;
  total: number;
  components: Array<{ key: string; maxMarks: number; labelEn: string }>;
} {
  const comps = generalTerms(meta).filter((t) => t.role === "component");
  const fin = finalTerm(meta);
  const first = comps[0]?.maxMarks || 0;
  const second = comps[1]?.maxMarks || 0;
  const third = comps.slice(2).reduce((s, t) => s + (t.maxMarks || 0), 0);
  const annual = fin.maxMarks || 0;
  const internal = fin.internalMax || 0;
  return {
    first,
    second,
    third,
    internal,
    annual,
    total: totalTermMaxFromMeta(meta),
    components: comps.map((c) => ({
      key: c.key,
      maxMarks: c.maxMarks,
      labelEn: c.labelEn,
    })),
  };
}

function resultRows(config: MarksSheetConfig): MarksSheetExamRowDef[] {
  return [
    {
      key: "converted",
      label: "રૂપાંતરણ ગુણ",
      maxMarks: config.convertedMax,
      kind: "converted",
    },
    {
      key: "achievement",
      label: "સિધ્ધિ ગુણ",
      maxMarks: config.achievementMax,
      kind: "achievement",
    },
    { key: "special", label: "વિશિષ્ટ ગુણ", maxMarks: null, kind: "special" },
    { key: "grace", label: "કૃપા ગુણ", maxMarks: 10, kind: "grace" },
    {
      key: "final",
      label: "મેળવેલ ગુણ",
      maxMarks: config.convertedMax,
      kind: "final",
    },
  ];
}

/** Songadh HS — school code used for std-specific marks-sheet layout. */
export const SONGADH_HS_SCHOOL_CODE = "24261004405";

/**
 * Official Songadh HS (24261004405) Std 11–12 marksheet scheme:
 * પ્રથમ 50 + દ્વિતીય 50 + આંતરિક 20 + વાર્ષિક 80 = 200 → રૂપાંતરણ 100.
 */
export function songadhHs1112TermMeta(): ExamTermMeta {
  return {
    version: 2,
    terms: [
      createComponentTerm({
        key: "mid1",
        labelEn: "First Exam",
        labelGu: "પ્રથમ",
        maxMarks: 50,
      }),
      createComponentTerm({
        key: "mid2",
        labelEn: "Second Exam",
        labelGu: "દ્વિતીય",
        maxMarks: 50,
      }),
      createFinalTerm({
        labelEn: "Annual Exam",
        labelGu: "વાર્ષિક",
        maxMarks: 80,
        internalMax: 20,
        totalMax: 100,
        marksDisplay: "split",
      }),
    ],
    midExamCount: 2,
  };
}

/** Stock mid1/mid2/final defaults that should become the Songadh HS 50+50+20+80 sheet. */
export function isReplaceableSongadhHsMeta(meta: ExamTermMeta): boolean {
  const matchesStock = (count: 1 | 2) => {
    const stock = defaultExamTermMeta(count);
    return (
      meta.terms.length === stock.terms.length &&
      meta.terms.every((term, index) => {
        const base = stock.terms[index];
        return (
          !!base &&
          term.key === base.key &&
          term.role === base.role &&
          term.maxMarks === base.maxMarks &&
          (term.internalMax ?? 0) === (base.internalMax ?? 0)
        );
      })
    );
  };
  return matchesStock(1) || matchesStock(2);
}

/** Standard 9 default: 50 marks per exam, 17 required to pass. */
export function secondaryStd9TermMeta(): ExamTermMeta {
  return {
    version: 2,
    terms: [
      createComponentTerm({
        key: "mid1",
        labelEn: "First Exam",
        labelGu: "પ્રથમ પરીક્ષા",
        maxMarks: 50,
        internalMax: 0,
        totalMax: 50,
        marksDisplay: "paper",
        passMarks: 17,
      }),
      createComponentTerm({
        key: "mid2",
        labelEn: "Second Exam",
        labelGu: "દ્વિતીય પરીક્ષા",
        maxMarks: 50,
        internalMax: 0,
        totalMax: 50,
        marksDisplay: "paper",
        passMarks: 17,
      }),
      createFinalTerm({
        labelEn: "Annual Exam",
        labelGu: "વાર્ષિક પરીક્ષા",
        maxMarks: 50,
        internalMax: 0,
        totalMax: 50,
        marksDisplay: "paper",
        passMarks: 17,
      }),
    ],
    midExamCount: 2,
  };
}

/** Standard 10 default: 80 marks per exam, 26 required to pass. */
export function secondaryStd10TermMeta(): ExamTermMeta {
  return {
    version: 2,
    terms: [
      createComponentTerm({
        key: "mid1",
        labelEn: "First Exam",
        labelGu: "પ્રથમ પરીક્ષા",
        maxMarks: 80,
        internalMax: 0,
        totalMax: 80,
        marksDisplay: "paper",
        passMarks: 26,
      }),
      createComponentTerm({
        key: "mid2",
        labelEn: "Second Exam",
        labelGu: "દ્વિતીય પરીક્ષા",
        maxMarks: 80,
        internalMax: 0,
        totalMax: 80,
        marksDisplay: "paper",
        passMarks: 26,
      }),
      createFinalTerm({
        labelEn: "Annual Exam",
        labelGu: "વાર્ષિક પરીક્ષા",
        maxMarks: 80,
        internalMax: 0,
        totalMax: 80,
        marksDisplay: "paper",
        passMarks: 26,
      }),
    ],
    midExamCount: 2,
  };
}

const SONGADH_HS_ROW_LABELS = ["પ્રથમ", "દ્વિતીય", "તૃતીય"] as const;
const SONGADH_STD12_ROW_LABELS = ["પ્રથમ પરીક્ષા", "દ્વિતીય પરીક્ષા"] as const;

/**
 * School 24261004405 · Std 11–12:
 * Physical marksheet layout:
 * - Std 11: પ્રથમ / દ્વિતીય / આંતરિક / વાર્ષિક / કુલ / રૂપાંતરણ / સિધ્ધિ / વિશિષ્ટ / કૃપા / મેળવેલ.
 * - Std 12: પ્રથમ પરીક્ષા / દ્વિતીય પરીક્ષા only.
 */
export function filterMarksSheetExamRowsForSchool(
  config: MarksSheetConfig,
  opts: { schoolCode?: string | null; standard?: string | null },
): MarksSheetConfig {
  const code = String(opts.schoolCode || "").trim();
  const std = String(opts.standard || "")
    .trim()
    .replace(/^0+/, "");
  if (code !== SONGADH_HS_SCHOOL_CODE || (std !== "11" && std !== "12")) return config;

  const maxRow =
    config.examRows.find((row) => row.kind === "max") ||
    ({ key: "max", label: "પરીક્ષા", maxMarks: null, kind: "max" } as MarksSheetExamRowDef);

  const componentPapers = config.examRows
    .filter(
      (row) =>
        row.scoreType !== "internal" &&
        (row.kind === "first" ||
          row.kind === "second" ||
          row.kind === "third" ||
          row.kind === "term"),
    )
    .map((row, index) => {
      const classicKind =
        index === 0 ? "first" : index === 1 ? "second" : index === 2 ? "third" : "term";
      const labelSource =
        std === "12"
          ? SONGADH_STD12_ROW_LABELS[index]
          : SONGADH_HS_ROW_LABELS[index];
      return {
        ...row,
        kind: classicKind as MarksSheetExamRowDef["kind"],
        label:
          labelSource ||
          String(row.label || "")
            .replace(/\s*—\s*પેપર\s*$/u, "")
            .trim() ||
          row.label,
        scoreType: "paper" as const,
      };
    });

  if (std === "12") {
    const std12Rows: MarksSheetExamRowDef[] = [];
    const firstRow: MarksSheetExamRowDef = componentPapers[0] || {
      key: "mid1",
      label: "પ્રથમ પરીક્ષા",
      maxMarks: 50,
      kind: "first",
      termKey: "mid1",
      scoreType: "paper",
    };
    const secondRow: MarksSheetExamRowDef = componentPapers[1] || {
      key: "mid2",
      label: "દ્વિતીય પરીક્ષા",
      maxMarks: 50,
      kind: "second",
      termKey: "mid2",
      scoreType: "paper",
    };
    std12Rows.push(
      { ...firstRow, label: "પ્રથમ પરીક્ષા", kind: "first", scoreType: "paper" },
      { ...secondRow, label: "દ્વિતીય પરીક્ષા", kind: "second", scoreType: "paper" },
    );
    const std12Max = std12Rows.reduce(
      (sum, row) => sum + (Number(row.maxMarks) || 0),
      0,
    );
    return {
      ...config,
      examRows: [maxRow, ...std12Rows],
      totalTermMax: std12Max > 0 ? std12Max : 100,
      convertedMax: 100,
      achievementMax: 0,
    };
  }

  const annualPaper = config.examRows.find(
    (row) => row.kind === "annual" && row.scoreType !== "internal",
  );
  const annualTermKey = annualPaper?.termKey || "final";

  let internalRow = config.examRows.find(
    (row) =>
      row.kind === "internal" ||
      (row.scoreType === "internal" &&
        (row.termKey === annualTermKey || row.termKey === "final")),
  );
  if (!internalRow) {
    internalRow = {
      key: "internal",
      label: "આંતરિક",
      maxMarks: 20,
      kind: "internal",
      termKey: annualTermKey,
      scoreType: "internal",
    };
  } else {
    internalRow = {
      ...internalRow,
      key: "internal",
      label: "આંતરિક",
      kind: "internal",
      scoreType: "internal",
      termKey: internalRow.termKey || annualTermKey,
      maxMarks: internalRow.maxMarks && internalRow.maxMarks > 0 ? internalRow.maxMarks : 20,
    };
  }

  const annualRow: MarksSheetExamRowDef | null = annualPaper
    ? {
        ...annualPaper,
        key: "annual",
        label: "વાર્ષિક",
        kind: "annual",
        scoreType: "paper",
      }
    : null;

  const totalMax =
    componentPapers.reduce((sum, row) => sum + (Number(row.maxMarks) || 0), 0) +
    (Number(internalRow.maxMarks) || 0) +
    (Number(annualRow?.maxMarks) || 0);

  const totalRow: MarksSheetExamRowDef = {
    key: "total",
    label: "કુલ પ્રાપ્ત ગુણ",
    maxMarks: totalMax > 0 ? totalMax : config.totalTermMax || 200,
    kind: "total",
  };

  const ensuredResults = resultRows(config).map((row) => {
    const existing = config.examRows.find((r) => r.kind === row.kind);
    return existing ? { ...row, ...existing, label: row.label, kind: row.kind } : row;
  });

  const examRows: MarksSheetExamRowDef[] = [
    maxRow,
    ...componentPapers,
    internalRow,
    ...(annualRow ? [annualRow] : []),
    totalRow,
    ...ensuredResults,
  ];

  return {
    ...config,
    examRows,
    totalTermMax: totalMax > 0 ? totalMax : config.totalTermMax || 200,
  };
}

function sheetRowsForTerm(
  t: ExamTermDef,
  opts: {
    classicKind?: MarksSheetExamRowDef["kind"];
    subjectScope?: "all" | "computer";
    keyPrefix?: string;
  } = {},
): MarksSheetExamRowDef[] {
  const classicKind = opts.classicKind || "term";
  const subjectScope = opts.subjectScope;
  const keyPrefix = opts.keyPrefix || "";
  const display = resolveMarksDisplay(t);
  const scopeTag = subjectScope ? { subjectScope } : {};

  if (display === "total") {
    return [
      {
        key: `${keyPrefix}${t.key}`,
        label: t.labelGu || t.labelEn,
        maxMarks: t.totalMax || t.maxMarks + (t.internalMax ?? 0),
        kind: classicKind,
        termKey: t.key,
        scoreType: "paper" as const,
        ...scopeTag,
      },
    ];
  }

  const paper: MarksSheetExamRowDef = {
    key: `${keyPrefix}${t.key}`,
    label:
      display === "split"
        ? `${t.labelGu || t.labelEn} — પેપર`
        : t.labelGu || t.labelEn,
    maxMarks: t.maxMarks,
    kind: classicKind,
    termKey: t.key,
    scoreType: "paper",
    ...scopeTag,
  };
  if (!termShowsInternalSplit(t)) return [paper];
  return [
    paper,
    {
      key: `${keyPrefix}${t.key}__internal`,
      label: `${t.labelGu || t.labelEn} — આંતરિક`,
      maxMarks: t.internalMax ?? 0,
      kind: "term",
      termKey: t.key,
      scoreType: "internal",
      ...scopeTag,
    },
  ];
}

/** Rebuild marks-sheet rows from configured exams */
export function applyTermMetaToSheetConfig(
  config: MarksSheetConfig,
  meta: ExamTermMeta,
): MarksSheetConfig {
  const total = totalTermMaxFromMeta(meta);
  const fin = finalTerm(meta);
  const comps = componentTerms(meta).filter((term) => !isComputerTerm(term));
  // Legacy only: old separate computer-only exams (COMP is normally a subject column)
  const compsComputer = computerTerms(meta);
  const legacyComputerOnly = compsComputer.length > 0;
  const computerTotal = legacyComputerOnly ? computerTermMaxFromMeta(meta) : 0;

  const configuredRows = comps.flatMap((t, idx) => {
    // Keep classic kinds for first 3 so old sheets stay familiar
    const classicKind =
      idx === 0 ? "first" : idx === 1 ? "second" : idx === 2 ? "third" : "term";
    return sheetRowsForTerm(t, {
      classicKind: classicKind as MarksSheetExamRowDef["kind"],
      subjectScope: legacyComputerOnly ? "all" : undefined,
    });
  });

  const finalLabel = fin.labelGu || fin.labelEn || "વાર્ષિક";
  const finalDisplay = resolveMarksDisplay(fin);
  const finalRows: MarksSheetExamRowDef[] =
    finalDisplay === "total"
      ? [
          {
            key: "annual",
            label: finalLabel,
            maxMarks: fin.totalMax || fin.maxMarks + (fin.internalMax ?? 0),
            kind: "annual",
            termKey: fin.key,
            scoreType: "paper",
            ...(legacyComputerOnly ? { subjectScope: "all" as const } : {}),
          },
        ]
      : [
          {
            key: "annual",
            label:
              finalDisplay === "split"
                ? `${finalLabel} — પેપર`
                : finalLabel,
            maxMarks: fin.maxMarks,
            kind: "annual",
            termKey: fin.key,
            scoreType: "paper",
            ...(legacyComputerOnly ? { subjectScope: "all" as const } : {}),
          },
        ];
  if (termShowsInternalSplit(fin)) {
    finalRows.push({
      key: "internal",
      label: `${finalLabel} — આંતરિક`,
      maxMarks: fin.internalMax ?? 0,
      kind: "internal",
      termKey: fin.key,
      scoreType: "internal",
      ...(legacyComputerOnly ? { subjectScope: "all" as const } : {}),
    });
  }

  // Legacy separate computer-only exams only (do not invent COMP rows from computerOutOf)
  const computerRows = compsComputer.flatMap((t, idx) =>
    sheetRowsForTerm(t, {
      classicKind: "term",
      subjectScope: "computer",
      keyPrefix: compsComputer.length > 1 ? `comp${idx + 1}_` : "comp_",
    }),
  );

  const examRows: MarksSheetExamRowDef[] = [
    { key: "max", label: "પરીક્ષા", maxMarks: null, kind: "max" },
    ...configuredRows,
    ...finalRows,
    ...computerRows,
    { key: "total", label: "કુલ પ્રાપ્ત ગુણ", maxMarks: total, kind: "total" },
    ...(computerTotal > 0
      ? [
          {
            key: "computer_total",
            label: "કોમ્પ્યુટર કુલ",
            maxMarks: computerTotal,
            kind: "total" as const,
            subjectScope: "computer" as const,
          },
        ]
      : []),
    ...resultRows(config),
  ];

  return {
    ...config,
    examRows,
    totalTermMax: total,
    computerTermMax: computerTotal || undefined,
  };
}

export function readTermScore(
  term: ExamTermDef,
  termData: MarksSheetTermData,
  annualMarks?: number | null,
): number | null {
  const fromScores =
    termData.scores?.[term.key] ?? termData.scores?.[term.fieldKey] ?? null;
  if (fromScores != null && fromScores !== undefined) return Number(fromScores);

  if (term.role === "final" || term.fieldKey === "annual") {
    // marksObtained defaults to 0 in DB — only trust it when an explicit
    // final/annual score was saved into remarks, or the value is > 0.
    if (annualMarks == null) return null;
    if (Number(annualMarks) === 0) return null;
    return Number(annualMarks);
  }

  if (term.fieldKey === "first") return termData.first ?? null;
  if (term.fieldKey === "second") return termData.second ?? null;
  if (term.fieldKey === "third") return termData.third ?? null;
  return null;
}

function finiteMark(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Marks entered on the term sheet live in remarks (`first` / `scores.mid1` +
 * optional `internalScores`). `ExamResult.marksObtained` stays 0 until an
 * annual total is saved, so mobile clients that read `marksObtained` would
 * show 0 or miss internal marks. Response-only: never write back to DB.
 */
export function displayMarksFromRemarks(
  remarks: string | null | undefined,
  stored?: number | null,
): { marksObtained: number; first: number | null; second: number | null } {
  const term = parseTermRemarks(remarks);
  const scores = term.scores || {};
  const internalScores = term.internalScores || {};
  const absent = term.absent || {};

  let firstPaper =
    finiteMark(term.first) ??
    finiteMark(scores.mid1) ??
    finiteMark(scores.first) ??
    finiteMark(scores.sem1);
  let firstInternal =
    finiteMark(internalScores.mid1) ??
    finiteMark(internalScores.first) ??
    finiteMark(internalScores.sem1);
  if (firstPaper == null && firstInternal == null) {
    const orphanKey = Object.keys(scores).find(
      (k) => k.toLowerCase().includes("computer") && finiteMark(scores[k]) != null,
    );
    if (orphanKey && !absent[orphanKey]) {
      firstPaper = finiteMark(scores[orphanKey]);
      firstInternal = finiteMark(internalScores[orphanKey]);
    }
  }
  const firstAbsent = Boolean(absent.mid1 || absent.first);
  const first = firstAbsent ? null : combineStoredTermMarks(firstPaper, firstInternal);

  const secondPaper =
    finiteMark(term.second) ??
    finiteMark(scores.mid2) ??
    finiteMark(scores.second) ??
    finiteMark(scores.sem2) ??
    finiteMark(scores.final);
  const secondInternal =
    finiteMark(internalScores.mid2) ??
    finiteMark(internalScores.second) ??
    finiteMark(internalScores.sem2) ??
    finiteMark(internalScores.final) ??
    finiteMark(term.internal);
  const secondAbsent = Boolean(absent.mid2 || absent.second || absent.final);
  const second = secondAbsent ? null : combineStoredTermMarks(secondPaper, secondInternal);

  const thirdPaper = finiteMark(term.third) ?? finiteMark(scores.mid3);
  const thirdInternal = finiteMark(internalScores.mid3);
  const thirdAbsent = Boolean(absent.mid3);
  const third = thirdAbsent ? null : combineStoredTermMarks(thirdPaper, thirdInternal);

  const anyAbsent = firstAbsent || secondAbsent || thirdAbsent;
  const saved = Number(stored);
  let shown: number | null =
    first ??
    second ??
    third ??
    (!anyAbsent && Number.isFinite(saved) && saved > 0 ? saved : null);
  if (shown == null && !anyAbsent) {
    for (const [k, value] of Object.entries(scores)) {
      const n = finiteMark(value);
      if (n != null) {
        shown = combineStoredTermMarks(n, finiteMark(internalScores[k]));
        break;
      }
    }
  }
  return {
    marksObtained: shown ?? 0,
    first,
    second,
  };
}

/** @deprecated use readTermScore */
export function termMarksValue(
  term: ExamTermDef,
  termData: MarksSheetTermData,
  annualMarks?: number | null,
): number | null {
  return readTermScore(term, termData, annualMarks);
}

export function writeTermScore(
  term: ExamTermDef,
  termData: MarksSheetTermData,
  value: number | null,
): { termData: MarksSheetTermData; annual: number | null } {
  const next: MarksSheetTermData = {
    ...termData,
    scores: { ...(termData.scores || {}) },
  };
  let annual: number | null = null;

  if (term.role === "final" || term.fieldKey === "annual") {
    annual = value;
    // Mirror into scores so 0 is distinguishable from "not entered"
    next.scores![term.key] = value;
    if (term.fieldKey && term.fieldKey !== term.key) {
      next.scores![term.fieldKey] = value;
    }
    return { termData: next, annual };
  }

  next.scores![term.key] = value;
  if (term.fieldKey === "first") next.first = value;
  else if (term.fieldKey === "second") next.second = value;
  else if (term.fieldKey === "third") next.third = value;

  return { termData: next, annual };
}

export function readTermInternalScore(
  term: ExamTermDef,
  termData: MarksSheetTermData,
): number | null {
  const map = termData.internalScores || {};
  const direct =
    map[term.key] ??
    (term.fieldKey ? map[term.fieldKey] : undefined);
  if (direct != null && direct !== undefined) return Number(direct);

  // Final / annual: legacy single internal field
  if (term.role === "final" || term.fieldKey === "annual") {
    return termData.internal != null ? Number(termData.internal) : null;
  }

  // Component terms: legacy alias keys only (read path — no DB write)
  if (term.key === "mid1" || term.fieldKey === "first") {
    if (map.first != null) return Number(map.first);
    if (map.mid1 != null) return Number(map.mid1);
    if (map.sem1 != null) return Number(map.sem1);
  }
  if (term.key === "mid2" || term.fieldKey === "second") {
    if (map.second != null) return Number(map.second);
    if (map.mid2 != null) return Number(map.mid2);
    if (map.sem2 != null) return Number(map.sem2);
  }

  return null;
}

export function writeTermInternalScore(
  term: ExamTermDef,
  termData: MarksSheetTermData,
  value: number | null,
): MarksSheetTermData {
  const next: MarksSheetTermData = {
    ...termData,
    internalScores: { ...(termData.internalScores || {}), [term.key]: value },
  };
  if (term.role === "final") next.internal = value;
  return next;
}

/** True when this exam term was saved as absent for the subject. */
export function readTermAbsent(
  term: ExamTermDef,
  termData: MarksSheetTermData,
): boolean {
  const map = termData.absent || {};
  if (map[term.key] === true) return true;
  if (term.fieldKey && map[term.fieldKey] === true) return true;
  return false;
}

export function writeTermAbsent(
  term: ExamTermDef,
  termData: MarksSheetTermData,
  absent: boolean,
): MarksSheetTermData {
  const nextMap: Record<string, boolean> = { ...(termData.absent || {}) };
  const keys = [term.key, term.fieldKey].filter((key): key is string => Boolean(key));
  for (const key of keys) {
    if (absent) nextMap[key] = true;
    else delete nextMap[key];
  }
  return { ...termData, absent: nextMap };
}

/**
 * Keep absent flags already stored in remarks when the class marks sheet is saved.
 * A newly typed mark above 0 clears absent for that term. Zero stays absent until
 * the marks-entry AB box is unchecked.
 */
export function mergeSheetAbsent(
  previous: Record<string, boolean> | undefined,
  incoming: {
    absent?: Record<string, boolean> | null;
    first?: number | null;
    second?: number | null;
    third?: number | null;
    annual?: number | null;
    scores?: Record<string, number | null> | null;
  },
): Record<string, boolean> {
  const next: Record<string, boolean> = { ...(previous || {}) };
  if (incoming.absent && typeof incoming.absent === "object") {
    for (const [key, flag] of Object.entries(incoming.absent)) {
      if (flag) next[key] = true;
      else delete next[key];
    }
  }
  const clearIfEntered = (key: string, value: unknown) => {
    if (value == null || value === "") return;
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) delete next[key];
  };
  clearIfEntered("mid1", incoming.first);
  clearIfEntered("first", incoming.first);
  clearIfEntered("mid2", incoming.second);
  clearIfEntered("second", incoming.second);
  clearIfEntered("mid3", incoming.third);
  clearIfEntered("third", incoming.third);
  clearIfEntered("final", incoming.annual);
  clearIfEntered("annual", incoming.annual);
  for (const [key, value] of Object.entries(incoming.scores || {})) {
    clearIfEntered(key, value);
  }
  return next;
}

/** @deprecated use writeTermScore */
export function setTermMarksValue(
  term: ExamTermDef,
  termData: MarksSheetTermData,
  value: number | null,
) {
  return writeTermScore(term, termData, value);
}

export function collectComponentScores(
  termData: MarksSheetTermData,
  meta: ExamTermMeta,
): Record<string, number | null> {
  const out: Record<string, number | null> = { ...(termData.scores || {}) };
  for (const term of componentTerms(meta)) {
    out[term.key] = readTermScore(term, termData, null);
  }
  // legacy mirrors
  if (termData.first != null && out.mid1 == null) out.mid1 = termData.first;
  if (termData.second != null && out.mid2 == null) out.mid2 = termData.second;
  if (termData.third != null && out.mid3 == null) out.mid3 = termData.third;
  return out;
}

export function numericSubjects(config: {
  subjects: MarksSheetSubjectDef[];
}): MarksSheetSubjectDef[] {
  return config.subjects.filter((s) => s.type === "numeric");
}

export function computeTermCompletion(
  term: ExamTermDef,
  meta: ExamTermMeta,
  students: Array<{
    subjectMarks: Array<{
      subjectCode: string;
      subjectName?: string | null;
      subjectType: "numeric" | "grade";
      termValue: number | null;
      internalValue?: number | null;
      isAbsent?: boolean;
    }>;
  }>,
): {
  complete: number;
  partial: number;
  pending: number;
  total: number;
  percent: number;
} {
  const total = students.length;
  if (!total)
    return { complete: 0, partial: 0, pending: 0, total: 0, percent: 0 };

  let complete = 0;
  let partial = 0;
  let pending = 0;

  for (const st of students) {
    const numeric = st.subjectMarks.filter(
      (s) =>
        s.subjectType === "numeric" &&
        termAllowsSubject(term, meta, s.subjectCode, s.subjectName),
    );
    if (!numeric.length) {
      pending++;
      continue;
    }
    const needInternal = resolveTermInternalMax(term) > 0;
    const filled = numeric.filter((s) => {
      if (s.isAbsent) return true;
      const paperDone = s.termValue != null;
      const internalDone = !needInternal || s.internalValue != null;
      return paperDone && internalDone;
    }).length;
    if (filled >= numeric.length) complete++;
    else if (filled > 0) partial++;
    else pending++;
  }

  return {
    complete,
    partial,
    pending,
    total,
    percent: Math.round((complete / total) * 100),
  };
}

/** Paper / external mark field names accepted from web + mobile clients */
export const TERM_PAPER_MARK_KEYS = [
  "termValue",
  "externalValue",
  "external",
  "paperValue",
  "paperMarks",
  "paper",
  "marks",
  "value",
] as const;

/** Teacher / internal mark field names accepted from web + mobile clients */
export const TERM_INTERNAL_MARK_KEYS = [
  "internalValue",
  "internal",
  "internalMarks",
  "teacherMarks",
  "teacherValue",
  "teacher",
] as const;

/**
 * Read an optional numeric mark from a subject payload.
 * `undefined` = field omitted (leave existing DB value unchanged).
 * `null` = explicit clear.
 */
export function pickSubjectMarkField(
  sub: Record<string, unknown>,
  keys: readonly string[],
): number | null | undefined {
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(sub, key)) continue;
    const raw = sub[key];
    if (raw === null || raw === "") return null;
    if (raw === undefined) continue;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return undefined;
}

export function resolveTermInternalMax(term: ExamTermDef): number {
  // Paper-only / total display: do not invent an internal column
  if (resolveMarksDisplay(term) !== "split") return 0;
  if ((term.internalMax ?? 0) > 0) return term.internalMax ?? 0;
  const derived = Math.max(0, (term.totalMax ?? 0) - (term.maxMarks ?? 0));
  if (derived > 0) return derived;
  return 0;
}

export function clampTermMarks(
  term: ExamTermDef,
  value: number | null,
): number | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  // Whole marks only — 15.5 → 16
  const rounded = Math.round(value);
  return Math.min(Math.max(0, rounded), term.maxMarks);
}

function matchTermExamSubject(
  def: MarksSheetSubjectDef,
  examSubjects: Array<{ id: string; code: string | null; name: string }>,
) {
  const direct =
    examSubjects.find((s) => s.code === def.code) ||
    examSubjects.find((s) => s.name === def.name);
  if (direct) return direct;

  const defCode = String(def.code || "").trim().toUpperCase();
  const defName = String(def.name || "").trim();
  const isSanskritDef =
    defCode === "SAN" || defCode === "SANS" || defName === "સંસ્કૃત";
  if (isSanskritDef) {
    const hasSci = examSubjects.some((s) => {
      const c = String(s.code || "").trim().toUpperCase();
      return c === "SCI" && String(s.name || "").trim() === "વિજ્ઞાન";
    });
    if (hasSci) {
      // Some 6-8 exams misfile સંસ્કૃત under code SS/SOCI with name "વિજ્ઞાન"
      const misfiledSan = examSubjects.find((s) => {
        const c = String(s.code || "").trim().toUpperCase();
        return (c === "SS" || c === "SOCI") && String(s.name || "").trim() === "વિજ્ઞાન";
      });
      if (misfiledSan) return misfiledSan;
    }
  }
  return null;
}

export function buildStudentTermRows(
  termKey: ExamTermKey,
  meta: ExamTermMeta,
  sheetConfig: ReturnType<typeof getMarksSheetConfig> | MarksSheetConfig,
  students: Array<{
    id: string;
    firstName: string;
    middleName?: string | null;
    surname: string;
    firstNameGu?: string | null;
    middleNameGu?: string | null;
    surnameGu?: string | null;
    fatherName?: string | null;
    fatherNameGu?: string | null;
    rollNumber?: string | null;
    grNumber?: string | null;
    dateOfBirth?: string | null;
  }>,
  results: Array<{
    studentId: string;
    subjectId: string;
    marksObtained: number;
    remarks: string | null;
  }>,
  examSubjects: Array<{ id: string; code: string | null; name: string }>,
) {
  const term = getTerm(meta, termKey);
  if (!term) return [];
  const subjects = filterSubjectsForTerm(sheetConfig.subjects, term, meta);

  return students.map((st) => {
    const subjectMarks = subjects.map((def) => {
      const examSub = matchTermExamSubject(def, examSubjects);
      const result = examSub
        ? results.find(
            (r) => r.studentId === st.id && r.subjectId === examSub.id,
          )
        : null;
      const termData = parseTermRemarks(result?.remarks);
      let isAbsent = readTermAbsent(term, termData);
      let termValue = isAbsent
        ? null
        : readTermScore(term, termData, result?.marksObtained ?? null);
      let internalValue = isAbsent
        ? null
        : readTermInternalScore(term, termData);

      // Legacy computer term meta mathi kadhi nakhyo hoy pan juuna computer
      // marks remarks ma computer_* key ma padya hoy — e marks pehli general
      // pariksha (mid1) ma dekhayva joie, result mathi gayab na thay.
      // (Display/read only — DB ma kai badlatu nathi.)
      if (
        def.type === "numeric" &&
        isComputerSubject(def.code, def.name) &&
        !isComputerTerm(term) &&
        term.role === "component" &&
        !hasComputerExams(meta) &&
        orderedComponentTerms(meta).filter((t) => !isComputerTerm(t))[0]?.key ===
          term.key &&
        readTermScore(term, termData, null) == null &&
        readTermInternalScore(term, termData) == null
      ) {
        const scores = termData.scores || {};
        const orphanKey = Object.keys(scores).find(
          (k) =>
            k.toLowerCase().includes("computer") &&
            typeof scores[k] === "number" &&
            !Number.isNaN(scores[k] as number),
        );
        if (orphanKey) {
          if (termData.absent?.[orphanKey]) {
            isAbsent = true;
            termValue = null;
            internalValue = null;
          } else {
            termValue = scores[orphanKey] ?? null;
            internalValue = termData.internalScores?.[orphanKey] ?? null;
          }
        }
      }

      const display = resolveMarksDisplay(term);
      const internalMax = resolveTermInternalMax(term);
      const showInternal =
        display === "split" && internalMax > 0 && def.type === "numeric";
      const entryAsTotal = display === "total" && def.type === "numeric";
      const paperMax = entryAsTotal
        ? Math.max(
            0,
            Number(term.totalMax) ||
              (Number(term.maxMarks) || 0) + (Number(term.internalMax) || 0),
          )
        : term.maxMarks;
      // Paper-only / total: fold legacy 80+20 (or any leftover internal) into one value
      const displayTermValue =
        def.type === "grade"
          ? null
          : showInternal
            ? termValue
            : combineStoredTermMarks(termValue, internalValue);

      return {
        subjectCode: def.code,
        subjectName: def.name,
        subjectType: def.type,
        examSubjectId: examSub?.id ?? null,
        termValue: displayTermValue,
        /** Raw paper mark before any paper+internal folding (view filter) */
        paperValue: def.type === "grade" || isAbsent ? null : termValue,
        /** Raw internal mark even when folded into termValue (view filter) */
        internalRawValue: def.type === "grade" || isAbsent ? null : internalValue,
        hasSplitMarks:
          def.type !== "grade" &&
          !isAbsent &&
          (termValue != null || internalValue != null),
        /** Alias for mobile clients that bind marksObtained (DB column is often 0). */
        marksObtained: displayTermValue ?? 0,
        obtained: displayTermValue ?? 0,
        marks: displayTermValue,
        /** Alias for mobile clients */
        externalValue: displayTermValue,
        internalValue: showInternal ? internalValue : null,
        /** Alias for mobile clients */
        internal: showInternal ? internalValue : null,
        internalMax: showInternal ? internalMax : 0,
        paperMax,
        marksDisplay: display,
        isComputer: isComputerSubject(def.code, def.name),
        letterGrade: def.type === "grade" ? termData.letterGrade : null,
        isAbsent,
      };
    });

    return {
      studentId: st.id,
      firstName: st.firstName,
      middleName: st.middleName,
      surname: st.surname,
      firstNameGu: st.firstNameGu,
      middleNameGu: st.middleNameGu,
      surnameGu: st.surnameGu,
      fatherName: st.fatherName,
      fatherNameGu: st.fatherNameGu,
      rollNumber: st.rollNumber,
      grNumber: st.grNumber,
      dateOfBirth: st.dateOfBirth,
      subjectMarks,
    };
  });
}

export type TermStudentRow = ReturnType<typeof buildStudentTermRows>[number];

/** Build meta from UI template list */
export function metaFromTemplateTerms(
  items: Array<{
    key?: string;
    labelEn: string;
    labelGu?: string;
    maxMarks: number;
    totalMax?: number;
    role?: ExamTermRole;
    internalMax?: number;
    marksDisplay?: MarksDisplayMode;
    passMarks?: number;
    computerOutOf?: number;
    examDate?: string | null;
    subjectScope?: ExamSubjectScope;
  }>,
): ExamTermMeta {
  const components: ExamTermDef[] = [];
  let final: ExamTermDef | null = null;

  for (const item of items) {
    if (item.role === "final" || item.key === "final") {
      const maxMarks = item.maxMarks;
      const internalMax = item.internalMax ?? 0;
      const totalMax = item.totalMax ?? maxMarks + internalMax;
      const marksDisplay = normalizeMarksDisplay(item.marksDisplay, internalMax);
      const outOf = marksDisplay === "total" ? totalMax : maxMarks;
      final = withStatus({
        key: "final",
        labelEn: item.labelEn,
        labelGu: item.labelGu || item.labelEn,
        fieldKey: "annual",
        role: "final",
        maxMarks,
        internalMax,
        totalMax,
        marksDisplay,
        passMarks: normalizePassMarks(item.passMarks, outOf),
        computerOutOf: Math.max(0, Number(item.computerOutOf) || 0) || undefined,
        subjectScope: "all",
      });
      if (item.examDate) final.examDate = item.examDate;
      continue;
    }
    const term = createComponentTerm({
      key: item.key,
      labelEn: item.labelEn,
      labelGu: item.labelGu,
      maxMarks: item.maxMarks,
      internalMax: item.internalMax,
      totalMax: item.totalMax,
      marksDisplay: item.marksDisplay,
      passMarks: item.passMarks,
      computerOutOf: item.computerOutOf,
      existingKeys: components.map((c) => c.key),
      subjectScope: item.subjectScope === "computer" ? "computer" : "all",
    });
    if (item.examDate) term.examDate = item.examDate;
    components.push(term);
  }

  // If no explicit final was given but we have components, promote the last
  // non-computer component to final so the term list always has a final entry.
  if (!final && components.length > 0) {
    const lastGeneralIdx = [...components]
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => c.subjectScope !== "computer")
      .pop();

    if (lastGeneralIdx) {
      const promoted = components[lastGeneralIdx.i]!;
      final = withStatus({
        ...promoted,
        role: "final",
        fieldKey: "annual",
      });
      components.splice(lastGeneralIdx.i, 1);
    }
  }

  // Build ordered terms — components first, then final (if any)
  const orderedTerms: ExamTermDef[] = final
    ? [...components, final]
    : components;

  return {
    version: 2,
    terms: orderedTerms,
    midExamCount: components.length,
  };
}

export type ExamTermTemplateInput = {
  key?: string;
  labelEn: string;
  labelGu?: string;
  maxMarks: number;
  totalMax?: number;
  role?: ExamTermRole;
  internalMax?: number;
  marksDisplay?: MarksDisplayMode;
  passMarks?: number;
  computerOutOf?: number;
  examDate?: string | null;
  subjectScope?: ExamSubjectScope;
};

/**
 * Add or update a single exam on a class without wiping the others.
 * `startFresh` is for first create on unused starter meta.
 */
export function mergeExamTermIntoMeta(
  prev: ExamTermMeta | null,
  item: ExamTermTemplateInput,
  options?: {
    startFresh?: boolean;
    createdBy?: { id: string; name: string } | null;
  },
): ExamTermMeta {
  const baseTerms = options?.startFresh ? [] : prev?.terms ?? [];
  const isFinal = item.role === "final" || item.key === "final";
  const older = item.key
    ? baseTerms.find((term) => term.key === item.key)
    : undefined;
  const internalMax = item.internalMax ?? 0;
  const marksDisplay = normalizeMarksDisplay(
    item.marksDisplay ?? older?.marksDisplay,
    internalMax,
  );
  const totalMax = item.totalMax ?? item.maxMarks + internalMax;
  const outOf = marksDisplay === "total" ? totalMax : item.maxMarks;
  const passMarks =
    item.passMarks !== undefined
      ? normalizePassMarks(item.passMarks, outOf)
      : normalizePassMarks(older?.passMarks, outOf);

  const computerOutOf =
    item.computerOutOf !== undefined
      ? Math.max(0, Number(item.computerOutOf) || 0) || undefined
      : older?.computerOutOf;

  const incoming: ExamTermDef = isFinal
    ? withStatus({
        key: "final",
        labelEn: item.labelEn,
        labelGu: item.labelGu || item.labelEn,
        fieldKey: "annual",
        role: "final",
        maxMarks: item.maxMarks,
        internalMax,
        totalMax,
        marksDisplay,
        passMarks,
        computerOutOf,
        subjectScope: "all",
        published: older?.published ?? false,
        publishedAt: older?.publishedAt ?? null,
        locked: older?.locked ?? false,
        examDate: item.examDate ?? older?.examDate ?? null,
      })
    : createComponentTerm({
        key: item.key,
        labelEn: item.labelEn,
        labelGu: item.labelGu,
        maxMarks: item.maxMarks,
        internalMax: item.internalMax,
        totalMax: item.totalMax,
        marksDisplay,
        passMarks,
        computerOutOf,
        existingKeys: baseTerms.map((term) => term.key),
        subjectScope: item.subjectScope === "computer" ? "computer" : "all",
      });

  if (older && incoming.key === older.key) {
    incoming.published = older.published;
    incoming.publishedAt = older.publishedAt;
    incoming.locked = older.locked;
    incoming.examDate = item.examDate ?? older.examDate ?? incoming.examDate;
    incoming.createdById = older.createdById ?? incoming.createdById ?? null;
    incoming.createdByName = older.createdByName ?? incoming.createdByName ?? null;
    incoming.createdAt = older.createdAt ?? incoming.createdAt ?? null;
    if (item.computerOutOf === undefined && older.computerOutOf) {
      incoming.computerOutOf = older.computerOutOf;
    }
  }
  if (!incoming.createdById && options?.createdBy) {
    incoming.createdById = options.createdBy.id;
    incoming.createdByName = options.createdBy.name;
    incoming.createdAt = new Date().toISOString();
  }

  let terms = baseTerms.filter((term) => term.key !== incoming.key);
  if (incoming.role === "final") {
    terms = terms.map((term) =>
      term.role === "final"
        ? { ...term, role: "component" as const }
        : term,
    );
  }
  terms.push(incoming);

  const components = terms.filter((term) => term.role === "component");
  const final = terms.find((term) => term.role === "final");
  return {
    version: 2,
    terms: final ? [...components, final] : components,
    midExamCount: components.length,
    ...(prev?.termAttendance ? { termAttendance: prev.termAttendance } : {}),
  };
}

export type ResolvedTermAttendanceBucket = {
  present: number | null;
  total: number | null;
};

export type ResolvedStudentTermAttendance = {
  byTerm: Record<string, ResolvedTermAttendanceBucket>;
  sem1: ResolvedTermAttendanceBucket;
  sem2: ResolvedTermAttendanceBucket;
  annual: ResolvedTermAttendanceBucket;
};

/**
 * Resolve per-exam and combined annual attendance for one student from `Exam.termMeta.termAttendance`,
 * mapping first/second exam keys cleanly to `sem1`, `sem2`, and `annual` (sum of saved terms).
 */
export function resolveTermAttendanceForStudent(
  meta: ExamTermMeta,
  studentId: string,
  fallbackAnnual?: { present: number | null; total: number | null } | null,
): ResolvedStudentTermAttendance {
  const map = meta.termAttendance || {};
  const byTerm: Record<string, ResolvedTermAttendanceBucket> = {};

  const pickBucket = (key?: string | null): ResolvedTermAttendanceBucket => {
    if (!key) return { present: null, total: null };
    const rec = map[key];
    if (!rec) return { present: null, total: null };
    const rawPresent = Object.prototype.hasOwnProperty.call(rec.students, studentId)
      ? rec.students[studentId]
      : null;
    const total = rec.totalDays > 0 ? rec.totalDays : rawPresent != null ? rec.totalDays : null;
    const present = rawPresent != null && Number.isFinite(rawPresent) ? rawPresent : null;
    return { present, total };
  };

  for (const key of Object.keys(map)) {
    byTerm[key] = pickBucket(key);
  }

  const comps = componentTerms(meta).filter((t) => !isComputerTerm(t));
  const fin = meta.terms.find((t) => t.role === "final") || null;
  const firstKey = comps[0]?.key || "mid1";
  const secondTerm =
    comps[1] &&
    ((comps[1].maxMarks || 0) > 0 || (comps[1].internalMax || 0) > 0)
      ? comps[1]
      : fin;
  const secondKey = secondTerm?.key || "mid2";

  const sem1Bucket =
    byTerm[firstKey]?.total != null || byTerm[firstKey]?.present != null
      ? byTerm[firstKey]
      : byTerm.sem1 || byTerm.mid1 || { present: null, total: null };
  const sem2Bucket =
    byTerm[secondKey]?.total != null || byTerm[secondKey]?.present != null
      ? byTerm[secondKey]
      : byTerm.sem2 || byTerm.mid2 || byTerm.final || { present: null, total: null };

  if (sem1Bucket.total != null || sem1Bucket.present != null) {
    byTerm.sem1 = sem1Bucket;
  }
  if (sem2Bucket.total != null || sem2Bucket.present != null) {
    byTerm.sem2 = sem2Bucket;
  }

  let annual: ResolvedTermAttendanceBucket;
  if (byTerm.annual && (byTerm.annual.total != null || byTerm.annual.present != null)) {
    annual = byTerm.annual;
  } else {
    let totalSum = 0;
    let hasTotal = false;
    let presentSum = 0;
    let hasPresent = false;
    const seenKeys = new Set<string>();
    const termOrderKeys = [
      ...meta.terms.filter((t) => !isComputerTerm(t)).map((t) => t.key),
      ...Object.keys(map),
    ];
    for (const k of termOrderKeys) {
      if (k === "annual" || k === "sem1" || k === "sem2" || seenKeys.has(k)) continue;
      seenKeys.add(k);
      const rec = map[k];
      if (!rec) continue;
      const p = Object.prototype.hasOwnProperty.call(rec.students, studentId)
        ? rec.students[studentId]
        : null;
      if (rec.totalDays > 0) {
        totalSum += rec.totalDays;
        hasTotal = true;
      }
      if (p != null && Number.isFinite(p)) {
        presentSum += p;
        hasPresent = true;
      }
    }
    if (hasTotal || hasPresent) {
      annual = {
        present: hasPresent ? presentSum : null,
        total: hasTotal ? totalSum : null,
      };
    } else if (
      fallbackAnnual &&
      (fallbackAnnual.present != null || fallbackAnnual.total != null)
    ) {
      annual = {
        present: fallbackAnnual.present ?? null,
        total: fallbackAnnual.total ?? null,
      };
    } else {
      annual = { present: null, total: null };
    }
  }

  if (annual.total != null || annual.present != null) {
    byTerm.annual = annual;
  }

  return { byTerm, sem1: sem1Bucket, sem2: sem2Bucket, annual };
}

export { parseTermRemarks, serializeTermRemarks };
