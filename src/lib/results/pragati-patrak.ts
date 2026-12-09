import { SCHOOL_LOGO_URL } from "@/lib/school-assets";
import { parseTermRemarks } from "@/lib/results/marks-sheet-config";
import {
  combineStoredTermMarks,
  computerTerms,
  finalTerm,
  hasComputerExams,
  isComputerSubject,
  isComputerTerm,
  orderedComponentTerms,
  parseExamTermMeta,
  readTermAbsent,
  readTermInternalScore,
  readTermScore,
  type ExamTermDef,
  type ExamTermMeta,
} from "@/lib/results/exam-terms";

/** Songadh Primary (24261004403 / 24261004404) — પ્રગતિપત્રક */

export const PRAGATI_PATRAK_SCHOOL_CODES = ["24261004403", "24261004404"] as const;

export function isPragatiPatrakSchool(
  code?: string | null,
  udiseCode?: string | null,
): boolean {
  const c = (code || "").trim();
  const u = (udiseCode || "").trim();
  return (
    PRAGATI_PATRAK_SCHOOL_CODES.includes(c as (typeof PRAGATI_PATRAK_SCHOOL_CODES)[number]) ||
    PRAGATI_PATRAK_SCHOOL_CODES.includes(u as (typeof PRAGATI_PATRAK_SCHOOL_CODES)[number])
  );
}

/** પ્રગતિપત્રક result — primary ધોરણ 1–8 + બાલવાટિકા / playgroup (403/404) */
export const PRAGATI_RESULT_STANDARDS = ["1", "2", "3", "4", "5", "6", "7", "8"] as const;

export function isPragatiBalvatikaStandard(standard?: string | null): boolean {
  const raw = String(standard || "").trim();
  if (!raw) return false;
  const folded = raw.toLowerCase().replace(/\s+/g, "");
  if (/^balvatika$/i.test(raw) || raw === "બાલવાટિકા" || raw.includes("બાલવાટિકા")) {
    return true;
  }
  // Playgroup / nursery labels used for the same class at 24261004403
  if (
    folded === "playgroup" ||
    folded === "playgrp" ||
    folded === "nursery" ||
    folded === "kg" ||
    folded === "lkg" ||
    folded === "ukg"
  ) {
    return true;
  }
  if (raw === "પ્લે ગ્રુપ" || raw === "પ્લેગ્રુપ" || raw === "નર્સરી") return true;
  return false;
}

export function isPragatiResultStandard(standard?: string | null): boolean {
  if (isPragatiBalvatikaStandard(standard)) return true;
  const s = String(standard || "").trim().replace(/^0+/, "") || "";
  return PRAGATI_RESULT_STANDARDS.includes(
    s as (typeof PRAGATI_RESULT_STANDARDS)[number],
  );
}

export function shouldUsePragatiPatrakResult(
  schoolCode?: string | null,
  udiseCode?: string | null,
  standard?: string | null,
): boolean {
  return isPragatiPatrakSchool(schoolCode, udiseCode) && isPragatiResultStandard(standard);
}

export type PragatiSubjectDef = {
  key: string;
  name: string;
  /** Match exam subject names (en/gu, short forms) */
  aliases: string[];
  /** null = not applicable that semester (show —) */
  sem1Max: number | null;
  sem2Max: number | null;
};

/** Exact subject rows from official Songadh Primary progress report */
export const PRAGATI_PATRAK_SUBJECTS: PragatiSubjectDef[] = [
  {
    key: "guj",
    name: "ગુજરાતી",
    aliases: ["gujarati", "ગુજરાતી", "guj"],
    sem1Max: 100,
    sem2Max: 100,
  },
  {
    key: "hin",
    name: "હિન્દી",
    aliases: ["hindi", "હિન્દી", "हिंदी", "hin"],
    sem1Max: 100,
    sem2Max: 100,
  },
  {
    key: "eng",
    name: "અંગ્રેજી",
    aliases: ["english", "અંગ્રેજી", "eng"],
    sem1Max: 100,
    sem2Max: 100,
  },
  {
    key: "ss",
    name: "સા.વિજ્ઞાન/પર્યાવરણ",
    aliases: [
      "social science",
      "social studies",
      "social",
      "સામાજિક વિજ્ઞાન",
      "સા.વિજ્ઞાન/પર્યાવરણ",
      "સા.વિજ્ઞાન",
      "સામાજિક",
      "પર્યાવરણ",
      "environment",
      "ss",
      "sst",
    ],
    sem1Max: 100,
    sem2Max: 100,
  },
  {
    key: "math",
    name: "ગણિત",
    aliases: ["math", "maths", "mathematics", "ગણિત"],
    sem1Max: 100,
    sem2Max: 100,
  },
  {
    key: "sci",
    name: "વિજ્ઞાન",
    aliases: [
      "science",
      "વિજ્ઞાન",
      "વૈજ્ઞાનિક",
      "sci",
      "science/env",
    ],
    sem1Max: 100,
    sem2Max: 100,
  },
  {
    key: "art",
    name: "ચિત્રકામ",
    aliases: ["drawing", "art", "ચિત્રકામ", "चित्र"],
    sem1Max: null,
    sem2Max: 100,
  },
  {
    key: "san",
    name: "સંસ્કૃત",
    aliases: ["sanskrit", "સંસ્કૃત", "san", "sans"],
    sem1Max: 100,
    sem2Max: 100,
  },
  {
    key: "comp",
    name: "કોમ્પ્યુટર",
    aliases: ["computer", "કોમ્પ્યુટર", "કોમ્પ્યુટર", "comp", "ict"],
    sem1Max: 100,
    sem2Max: 100,
  },
  {
    key: "pe",
    name: "શારીરિક શિક્ષણ",
    aliases: [
      "physical",
      "pe",
      "શારીરિક",
      "શારીરિક શિક્ષણ",
      "શા. શિક્ષણ",
      "સ્વા.અને શા.શિક્ષણ",
      "health",
    ],
    sem1Max: null,
    sem2Max: 100,
  },
  {
    key: "gk",
    name: "સામાન્ય જ્ઞાન",
    aliases: ["gk", "general knowledge", "સામાન્ય જ્ઞાન", "samanya"],
    sem1Max: null,
    sem2Max: null,
  },
];

/** Official grade key printed on the card */
export const PRAGATI_GRADE_BANDS = [
  { grade: "A", min: 80, label: "80% કે તેથી વધુ" },
  { grade: "B", min: 65, label: "65% થી 79%" },
  { grade: "C", min: 50, label: "50% થી 64%" },
  { grade: "D", min: 35, label: "35% થી 49%" },
  { grade: "E", min: 0, label: "35% થી ઓછા" },
] as const;

/**
 * School 24261004404 — અભ્યાસ / વર્તણુંક grade words (official card).
 * A → ઉત્તમ, B → સારો/સારી, C → સાધારણ, D/E → નબળો/નબળી
 */
export const UPPER_PRIMARY_ABHYAS_BY_GRADE: Record<string, string> = {
  A: "ઉત્તમ",
  B: "સારો",
  C: "સાધારણ",
  D: "નબળો",
  E: "નબળો",
};

/** Official card sample: વર્તણુંક shows સારી for A–D. */
export const UPPER_PRIMARY_VARTANUK_BY_GRADE: Record<string, string> = {
  A: "સારી",
  B: "સારી",
  C: "સારી",
  D: "સારી",
  E: "સારી",
};

export function normalizePragatiLetterGrade(grade?: string | null): string {
  const g = String(grade || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-E]/g, "");
  return g.charAt(0) || "";
}

/** અભ્યાસ label from overall letter grade (A–E). */
export function upperPrimaryAbhyasLabel(grade?: string | null): string {
  const g = normalizePragatiLetterGrade(grade);
  return g ? UPPER_PRIMARY_ABHYAS_BY_GRADE[g] || "" : "";
}

/** વર્તણુંક label from overall letter grade (A–E). */
export function upperPrimaryVartanukLabel(grade?: string | null): string {
  const g = normalizePragatiLetterGrade(grade);
  return g ? UPPER_PRIMARY_VARTANUK_BY_GRADE[g] || "" : "";
}

export const PRAGATI_PASS_PERCENTAGE = 35;

/**
 * School 24261004404 · standards 6–8.
 * પ્રથમ સત્ર 800, દ્વિતીય સત્ર 1000, વર્ષાન્તે 1800.
 * Pass is 33 out of 100 on each subject that counts in that session.
 */
export const UPPER_PRIMARY_404_TOTALS = {
  sem1: 800,
  sem2: 1000,
  annual: 1800,
} as const;

export const UPPER_PRIMARY_404_PASS_OUT_OF_100 = 33;

const UPPER_PRIMARY_404_COUNT_KEYS = new Set([
  "guj",
  "hin",
  "eng",
  "ss",
  "math",
  "sci",
  "san",
  "comp",
  "art",
  "pe",
  "gk",
]);

export function isUpperPrimary404Standard(
  schoolCode?: string | null,
  standard?: string | null,
): boolean {
  if (String(schoolCode || "").trim() !== "24261004404") return false;
  const std = String(standard || "").trim().replace(/^0+/, "");
  return std === "6" || std === "7" || std === "8";
}

export type PragatiSubjectInput = {
  name: string;
  /** Exam/class subject code, used to tell વિજ્ઞાન from a mislabelled duplicate. */
  code?: string | null;
  maxMarks?: number | null;
  first?: number | null;
  second?: number | null;
  /** Theory / લેખિત out of 80, when stored apart from internal */
  theory1?: number | null;
  theory2?: number | null;
  /** Internal / આંતરિક out of 20 */
  internal1?: number | null;
  internal2?: number | null;
  absent1?: boolean;
  absent2?: boolean;
  /** Fallback when term marks missing */
  obtained?: number | null;
  letterGrade?: string | null;
};

/**
 * Display-only: if paper marks exist, add internal when present (no DB write).
 */
export function combineTheoryInternal(
  theory: number | null | undefined,
  internal: number | null | undefined,
): number | null {
  const paper = cleanMark(theory);
  const teacher = cleanMark(internal);
  if (paper == null && teacher == null) return null;
  if (paper != null) return paper + (teacher ?? 0);
  return teacher;
}

/** @deprecated Card is paper-only /100; kept for legacy split totals helpers. */
export const UPPER_PRIMARY_PAPER_MAX = 80;
export const UPPER_PRIMARY_INTERNAL_MAX = 20;

export type PragatiSubjectRow = {
  key: string;
  name: string;
  sem1Max: number | null;
  sem2Max: number | null;
  annualMax: number | null;
  sem1Obtained: number | null;
  sem2Obtained: number | null;
  annualObtained: number | null;
  sem1Theory: number | null;
  sem1Internal: number | null;
  sem2Theory: number | null;
  sem2Internal: number | null;
  annualTheory: number | null;
  annualInternal: number | null;
  sem1Grade: string;
  sem2Grade: string;
  annualGrade: string;
  sem1Absent: boolean;
  sem2Absent: boolean;
};

export type PragatiColumnTotals = {
  obtained: number;
  max: number;
  percentage: number | null;
  grade: string;
};

/** Official 404 card has 11 subject rows — pad shorter class lists for same UI proportion. */
export const PRAGATI_SUBJECT_ROW_TARGET = 11;

export function emptyPragatiSubjectRow(key: string): PragatiSubjectRow {
  return {
    key,
    name: "",
    sem1Max: null,
    sem2Max: null,
    annualMax: null,
    sem1Obtained: null,
    sem2Obtained: null,
    annualObtained: null,
    sem1Theory: null,
    sem1Internal: null,
    sem2Theory: null,
    sem2Internal: null,
    annualTheory: null,
    annualInternal: null,
    sem1Grade: "",
    sem2Grade: "",
    annualGrade: "",
    sem1Absent: false,
    sem2Absent: false,
  };
}

/** Pad to target rows so બાલવાટિકા / Std 1–2 cards match 404 table height. */
export function padPragatiSubjectRows(
  rows: PragatiSubjectRow[],
  target = PRAGATI_SUBJECT_ROW_TARGET,
): PragatiSubjectRow[] {
  if (rows.length >= target) return rows;
  const out = [...rows];
  while (out.length < target) {
    out.push(emptyPragatiSubjectRow(`__pad-${out.length}`));
  }
  return out;
}

function norm(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[.\s_/·\-–—]+/g, "")
    .trim();
}

/**
 * Match exam subject → પ્રગતિપત્રક row.
 * Exact matches first. Do NOT let short names like "વિજ્ઞાન" match
 * longer aliases like "સામાજિક વિજ્ઞાન" (that was swallowing Science marks).
 */
export function matchPragatiSubject(
  subjectName: string,
  catalog: readonly PragatiSubjectDef[] = PRAGATI_PATRAK_SUBJECTS,
): PragatiSubjectDef | null {
  const n = norm(subjectName);
  if (!n) return null;
  const list = catalog.length ? catalog : PRAGATI_PATRAK_SUBJECTS;

  // 1) Exact name / alias
  for (const def of list) {
    if (norm(def.name) === n) return def;
    for (const a of def.aliases) {
      if (norm(a) === n) return def;
    }
  }

  // 2) Subject contains an alias (prefer longest alias — more specific)
  let best: { def: PragatiSubjectDef; score: number } | null = null;
  for (const def of list) {
    const tokens = [def.name, ...def.aliases].map(norm).filter(Boolean);
    for (const an of tokens) {
      // Skip tiny tokens ("ss","pe") for fuzzy contains — too ambiguous
      if (an.length < 3) continue;
      if (n.includes(an)) {
        const score = an.length;
        if (!best || score > best.score) best = { def, score };
      }
    }
  }
  return best?.def ?? null;
}

export function pragatiGradeFromPercent(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return "";
  if (pct >= 80) return "A";
  if (pct >= 65) return "B";
  if (pct >= 50) return "C";
  if (pct >= 35) return "D";
  return "E";
}

export function pragatiPercent(
  obtained: number | null,
  max: number | null,
): number | null {
  if (obtained == null || max == null || max <= 0) return null;
  return Math.round((obtained / max) * 10000) / 100;
}

function cleanMark(v: number | null | undefined): number | null {
  if (v == null || Number.isNaN(Number(v))) return null;
  return Number(v);
}

/**
 * School 24261004403 — બાલવાટિકા / playgroup (50 marks per subject).
 * Same પ્રગતિપત્રક UI as 404; subject list matches marks sheet.
 */
export const PRAGATI_BALVATIKA_SUBJECTS: PragatiSubjectDef[] = [
  {
    key: "guj",
    name: "ગુજરાતી (ભાષા)",
    aliases: ["gujarati", "ગુજરાતી", "ગુજરાતી (ભાષા)", "guj", "ભાષા"],
    sem1Max: 50,
    sem2Max: 50,
  },
  {
    key: "math",
    name: "ગણિત",
    aliases: ["math", "maths", "mathematics", "ગણિત"],
    sem1Max: 50,
    sem2Max: 50,
  },
  {
    key: "curr",
    name: "અભ્યાસક્રમ",
    aliases: ["curriculum", "અભ્યાસક્રમ", "curr", "અભ્યા"],
    sem1Max: 50,
    sem2Max: 50,
  },
  {
    key: "eng",
    name: "અંગ્રેજી",
    aliases: ["english", "અંગ્રેજી", "eng"],
    sem1Max: 50,
    sem2Max: 50,
  },
  {
    key: "nyaya",
    name: "ન્યાયશાસ્ત્ર",
    aliases: ["nyaya", "ન્યાયશાસ્ત્ર", "ન્યા", "law"],
    sem1Max: 50,
    sem2Max: 50,
  },
];

/**
 * School 24261004404 progress card.
 * પ્રથમ સત્ર is 800: ચિત્રકામ, શારીરિક શિક્ષણ and સામાન્ય જ્ઞાન show —.
 * દ્વિતીય સત્ર is 1000: only સામાન્ય જ્ઞાન shows —.
 * વર્ષાન્તે is 1800 (800 + 1000).
 */
export function withUpperPrimaryResultMarks(
  def: PragatiSubjectDef,
  schoolCode?: string | null,
): PragatiSubjectDef {
  const code = String(schoolCode || "").trim();
  if (code !== "24261004404") return def;
  if (def.key === "art" || def.key === "pe") {
    const max = def.sem2Max ?? def.sem1Max ?? 100;
    return { ...def, sem1Max: null, sem2Max: max };
  }
  if (def.key === "gk") {
    return { ...def, sem1Max: null, sem2Max: null };
  }
  return def;
}

/**
 * School 24261004403 — official સત્ર કુલ (notebook):
 * |            | બાલવાટિકા | 1 | 2 | 3 | 4 | 5 |
 * | પ્રથમ સત્ર   | 200      | 250 | 250 | 700 | 700 | 700 |
 * | દ્વિતીય સત્ર | 250      | 300 | 300 | 800 | 800 | 900 |
 * | વાર્ષિક     | 450      | 550 | 550 | 1500 | 1500 | 1600 |
 *
 * Same subjects, but some rows are "—" in a satra (semMax null).
 */
export const PRIMARY_403_TERM_TOTALS: Record<
  string,
  { sem1: number; sem2: number; annual: number }
> = {
  Balvatika: { sem1: 200, sem2: 250, annual: 450 },
  "1": { sem1: 250, sem2: 300, annual: 550 },
  "2": { sem1: 250, sem2: 300, annual: 550 },
  "3": { sem1: 700, sem2: 800, annual: 1500 },
  "4": { sem1: 700, sem2: 800, annual: 1500 },
  "5": { sem1: 700, sem2: 900, annual: 1600 },
};

export function withPrimary403ResultMarks(
  def: PragatiSubjectDef,
  standard?: string | null,
): PragatiSubjectDef {
  const raw = String(standard || "").trim();
  const std = isPragatiBalvatikaStandard(raw)
    ? "Balvatika"
    : raw.replace(/^0+/, "") || raw;
  const key = String(def.key || "").toLowerCase();
  const liveMax = def.sem1Max ?? def.sem2Max ?? null;

  // બાલવાટિકા — પ્રથમ me ન્યાયશાસ્ત્ર —
  if (std === "Balvatika") {
    if (key === "nyaya") return { ...def, sem1Max: null, sem2Max: liveMax };
    return def;
  }

  // ધો. 1–2 — પ્રથમ me વિજ્ઞાન —
  if (std === "1" || std === "2") {
    if (key === "sci") return { ...def, sem1Max: null, sem2Max: liveMax };
    return def;
  }

  // ધો. 3–5
  // પ્રથમ: કમ્પ્યુટર + P.T. —
  // દ્વિતીય: ધો.3–4 me સામાન્ય જ્ઞાન —
  if (std === "3" || std === "4" || std === "5") {
    if (key === "comp" || key === "pt") {
      return { ...def, sem1Max: null, sem2Max: liveMax };
    }
    if (key === "gk" && (std === "3" || std === "4")) {
      return { ...def, sem1Max: liveMax, sem2Max: null };
    }
    return def;
  }

  return def;
}

/** Exact name/alias only — never fuzzy (વિજ્ઞાન must not swallow સામાજિક વિજ્ઞાન). */
function matchPragatiSubjectExact(
  subjectName: string,
  catalog: readonly PragatiSubjectDef[],
): PragatiSubjectDef | null {
  const n = norm(subjectName);
  if (!n) return null;
  for (const def of catalog) {
    if (norm(def.name) === n) return def;
    for (const a of def.aliases) {
      if (norm(a) === n) return def;
    }
  }
  return null;
}

/**
 * Build પ્રગતિપત્રક catalog from live exam/class subjects ONLY.
 * One input → one row (order + maxMarks preserved).
 * Live/dynamic mode does NOT apply notebook "—" overlays — DB marks must show.
 */
export function pragatiLiveDefsFromInputs(
  inputs: PragatiSubjectInput[],
  schoolCode?: string | null,
  standard?: string | null,
): PragatiSubjectDef[] | null {
  const named = inputs.filter((i) => String(i.name || "").trim());
  if (!named.length) return null;

  const seed = pragatiSubjectDefsFor(schoolCode, standard);
  const out: PragatiSubjectDef[] = [];
  const usedKeys = new Set<string>();

  for (let i = 0; i < named.length; i++) {
    const inp = named[i]!;
    const name = String(inp.name || "").trim();
    const matched = matchPragatiSubjectExact(name, seed);
    const rawMax =
      inp.maxMarks != null && Number.isFinite(Number(inp.maxMarks)) && Number(inp.maxMarks) > 0
        ? Number(inp.maxMarks)
        : matched?.sem1Max ?? matched?.sem2Max ?? 100;
    // Grade-only rows (max 0) still appear with null max so they don't inflate totals.
    const isGrade =
      inp.maxMarks != null && Number(inp.maxMarks) === 0;
    let key = matched?.key || `live-${norm(name) || i}`;
    const sessionKey = key;
    if (usedKeys.has(key)) key = `live-${i}-${norm(name) || i}`;
    usedKeys.add(key);

    const built: PragatiSubjectDef = {
      key,
      name, // keep exam/class label exactly
      aliases: matched?.aliases?.length
        ? Array.from(new Set([...matched.aliases, name]))
        : [name],
      sem1Max: isGrade ? null : rawMax,
      sem2Max: isGrade ? null : rawMax,
    };
    // Std 6–8: ચિત્રકામ / શારીરિક શિક્ષણ are — in પ્રથમ, સામાન્ય જ્ઞાન is — in both.
    if (
      isUpperPrimary404Standard(schoolCode, standard) &&
      UPPER_PRIMARY_404_COUNT_KEYS.has(sessionKey)
    ) {
      const session = withUpperPrimaryResultMarks(
        { ...built, key: sessionKey },
        schoolCode,
      );
      out.push({ ...session, key });
    } else {
      out.push(built);
    }
  }

  return out.length ? out : null;
}

/**
 * Aliases so exam subject names (from marks sheet) match પ્રગતિપત્રક rows.
 * Keep code-based keys stable for matching.
 */
const PRIMARY_403_ALIASES: Record<string, string[]> = {
  GUJ: ["gujarati", "ગુજરાતી", "ગુજરાતી (ભાષા)", "guj", "ભાષા"],
  MATH: ["math", "maths", "mathematics", "ગણિત"],
  ENG: ["english", "અંગ્રેજી", "eng"],
  HIN: ["hindi", "હિન્દી", "हिंदी", "hin"],
  SS: ["social", "સામાજિક જ્ઞાન", "સામાજિક", "સા.જ્ઞા", "ss"],
  SCI: ["science", "વિજ્ઞાન", "sci"],
  ENV: ["environment", "પર્યાવરણ", "પ.વ", "env"],
  GK: ["gk", "general knowledge", "સામાન્ય જ્ઞાન", "સા.જ્ઞા", "samanya"],
  COMP: ["computer", "કોમ્પ્યુટર", "કમ્પ્યુટર", "કમ્પ્યુ", "comp", "ict"],
  PT: ["pt", "p.t.", "p.t", "પી.ટી.", "physical", "pe", "શારીરિક", "શારીરિક શિક્ષણ"],
  CURR: ["curriculum", "અભ્યાસક્રમ", "curr", "અભ્યા"],
  NYAYA: ["nyaya", "ન્યાયશાસ્ત્ર", "ન્યા", "law"],
};

function primary403DefsFromMarksSheet(standard?: string | null): PragatiSubjectDef[] | null {
  // Lazy import avoided — keep mapping local + sync with marks-sheet-config names/codes.
  const std = String(standard || "").trim();
  const balvatika = isPragatiBalvatikaStandard(std);
  const n = balvatika
    ? "Balvatika"
    : std.replace(/^0+/, "") || std;

  type Row = { code: string; name: string; max: number };
  let rows: Row[] | null = null;
  if (n === "Balvatika") {
    rows = [
      { code: "GUJ", name: "ગુજરાતી (ભાષા)", max: 50 },
      { code: "MATH", name: "ગણિત", max: 50 },
      { code: "CURR", name: "અભ્યાસક્રમ", max: 50 },
      { code: "ENG", name: "અંગ્રેજી", max: 50 },
      { code: "NYAYA", name: "ન્યાયશાસ્ત્ર", max: 50 },
    ];
  } else if (n === "1" || n === "2") {
    rows = [
      { code: "GUJ", name: "ગુજરાતી", max: 50 },
      { code: "MATH", name: "ગણિત", max: 50 },
      { code: "ENG", name: "અંગ્રેજી", max: 50 },
      { code: "HIN", name: "હિન્દી", max: 50 },
      { code: "SS", name: "સામાજિક જ્ઞાન", max: 50 },
      { code: "SCI", name: "વિજ્ઞાન", max: 50 },
    ];
  } else if (n === "3" || n === "4" || n === "5") {
    rows = [
      { code: "GUJ", name: "ગુજરાતી", max: 100 },
      { code: "MATH", name: "ગણિત", max: 100 },
      { code: "ENV", name: "પર્યાવરણ", max: 100 },
      { code: "HIN", name: "હિન્દી", max: 100 },
      { code: "ENG", name: "અંગ્રેજી", max: 100 },
      { code: "GK", name: "સામાન્ય જ્ઞાન", max: 100 },
      { code: "SCI", name: "વિજ્ઞાન", max: 100 },
      { code: "COMP", name: "કમ્પ્યુટર", max: 100 },
      { code: "PT", name: "P.T.", max: 100 },
    ];
  }
  if (!rows) return null;

  return rows.map((r) =>
    withPrimary403ResultMarks(
      {
        key: r.code.toLowerCase(),
        name: r.name,
        aliases: PRIMARY_403_ALIASES[r.code] || [r.name, r.code.toLowerCase()],
        sem1Max: r.max,
        sem2Max: r.max,
      },
      n,
    ),
  );
}

/**
 * Subject catalog for પ્રગતિપત્રક print.
 * 24261004403 → class-wise subjects + correct max (50/100) from marks scheme.
 * 24261004404 → fixed 11-row upper-primary template.
 */
export function pragatiSubjectDefsFor(
  schoolCode?: string | null,
  standard?: string | null,
): PragatiSubjectDef[] {
  const code = String(schoolCode || "").trim();
  if (code === "24261004403") {
    const primary = primary403DefsFromMarksSheet(standard);
    if (primary?.length) return primary;
    if (isPragatiBalvatikaStandard(standard)) {
      return PRAGATI_BALVATIKA_SUBJECTS.map((d) =>
        withPrimary403ResultMarks(d, "Balvatika"),
      );
    }
  }
  if (isPragatiBalvatikaStandard(standard)) {
    return PRAGATI_BALVATIKA_SUBJECTS;
  }
  return PRAGATI_PATRAK_SUBJECTS.map((base) =>
    withUpperPrimaryResultMarks(base, schoolCode),
  );
}

export type PragatiExamTermScope = "all" | "sem1" | "sem2";

function upperPrimarySlot(
  inp: PragatiSubjectInput,
  seed: readonly PragatiSubjectDef[],
): string {
  const code = String(inp.code || "").trim().toUpperCase();
  const name = String(inp.name || "").trim();
  const n = norm(name);
  // Code SS labelled only "વિજ્ઞાન" is the Sanskrit column on some 6–8 exams.
  if ((code === "SS" || code === "SOCI") && n === norm("વિજ્ઞાન")) return "san-misfile";
  if (code === "SANS" || code === "SAN" || n === norm("સંસ્કૃત")) return "san";
  if (code === "DWR" || code === "ART" || n.includes(norm("ચિત્ર"))) return "art";
  if (code === "PE" || code === "PT" || n.includes(norm("શારીરિક"))) return "pe";
  if (code === "GK" || n === norm("સામાન્ય જ્ઞાન")) return "gk";
  if (code === "SCI" || n === norm("વિજ્ઞાન")) return "sci";
  if (code === "SOCI" || code === "SS" || n.includes(norm("સામાજિક"))) return "ss";
  if (code === "GUJ" || n === norm("ગુજરાતી")) return "guj";
  if (code === "HIN" || n === norm("હિન્દી")) return "hin";
  if (code === "ENG" || n === norm("અંગ્રેજી")) return "eng";
  if (code === "MATH" || n === norm("ગણિત")) return "math";
  if (code === "COMP" || n.includes(norm("કોમ્પ્યુટર")) || n.includes(norm("કમ્પ્યુટર"))) {
    return "comp";
  }
  return matchPragatiSubjectExact(name, seed)?.key || `extra:${n || code}`;
}

function inputRichness(inp: PragatiSubjectInput): number {
  let n = 0;
  for (const v of [
    inp.first,
    inp.second,
    inp.obtained,
    inp.theory1,
    inp.theory2,
    inp.internal1,
    inp.internal2,
  ]) {
    if (v != null && Number.isFinite(Number(v))) n += 1;
  }
  if (inp.absent1 || inp.absent2) n += 1;
  return n;
}

/**
 * Std 6–8: one row per subject. Drop repeated સામાન્ય જ્ઞાન.
 * A second "વિજ્ઞાન" stored under code SS is સંસ્કૃત when Sanskrit is missing.
 */
function prepareUpperPrimary404Inputs(
  inputs: PragatiSubjectInput[],
  schoolCode?: string | null,
  standard?: string | null,
): PragatiSubjectInput[] {
  if (!isUpperPrimary404Standard(schoolCode, standard)) return inputs;
  const seed = pragatiSubjectDefsFor(schoolCode, standard);
  const slotted = inputs.map((inp) => ({ inp, slot: upperPrimarySlot(inp, seed) }));
  const hasSan = slotted.some((s) => s.slot === "san");
  const named: PragatiSubjectInput[] = [];
  for (const row of slotted) {
    if (row.slot === "san-misfile") {
      if (hasSan) continue;
      named.push({ ...row.inp, name: "સંસ્કૃત", code: "SAN" });
      continue;
    }
    named.push(row.inp);
  }
  const best = new Map<string, PragatiSubjectInput>();
  const order: string[] = [];
  for (const inp of named) {
    const slot = upperPrimarySlot(inp, seed);
    const prev = best.get(slot);
    if (!prev) {
      best.set(slot, inp);
      order.push(slot);
      continue;
    }
    if (inputRichness(inp) > inputRichness(prev)) best.set(slot, inp);
  }
  return order.map((slot) => best.get(slot)!);
}

export function buildPragatiSubjectRows(
  inputs: PragatiSubjectInput[],
  options?: {
    schoolCode?: string | null;
    standard?: string | null;
    examTerm?: PragatiExamTermScope;
  },
): PragatiSubjectRow[] {
  const source = prepareUpperPrimary404Inputs(
    inputs,
    options?.schoolCode,
    options?.standard,
  );
  const used = new Set<number>();
  const rows: PragatiSubjectRow[] = [];
  const examTerm: PragatiExamTermScope = options?.examTerm || "all";
  const schoolCode = String(options?.schoolCode || "").trim();
  const isUpper404 = isUpperPrimary404Standard(options?.schoolCode, options?.standard);
  // 24261004404 Std 6–8 ALWAYS uses the official 11-row line-wise template
  // (GUJ, HIN, ENG, SS, MATH, SCI, ART, SAN, COMP, PE, GK) so subjects appear
  // in exact card order and missing entries like Sanskrit stay visible.
  const liveCatalog = isUpper404
    ? null
    : pragatiLiveDefsFromInputs(
        source,
        options?.schoolCode,
        options?.standard,
      );

  // Live path: 1:1 zip with named inputs — never fuzzy-rematch (that dropped marks).
  if (liveCatalog?.length) {
    const named = source.filter((i) => String(i.name || "").trim());
    for (let i = 0; i < liveCatalog.length; i++) {
      rows.push(computeSubjectRow(liveCatalog[i]!, named[i] || null, examTerm));
    }
  } else {
    const catalog = pragatiSubjectDefsFor(options?.schoolCode, options?.standard);
    const pickInput = (def: PragatiSubjectDef): PragatiSubjectInput | null => {
      for (let i = 0; i < source.length; i++) {
        if (used.has(i)) continue;
        const matchedKey = isUpper404
          ? upperPrimarySlot(source[i]!, catalog)
          : matchPragatiSubject(source[i]!.name, catalog)?.key;
        if (matchedKey === def.key) {
          used.add(i);
          return source[i]!;
        }
      }
      return null;
    };

    for (const def of catalog) {
      const input = pickInput(def);
      rows.push(computeSubjectRow(def, input, examTerm));
    }

    for (let i = 0; i < source.length; i++) {
      if (used.has(i)) continue;
      const inp = source[i]!;
      const name = String(inp.name || "").trim();
      if (!name) continue;
      const max =
        inp.maxMarks != null && Number(inp.maxMarks) > 0
          ? Number(inp.maxMarks)
          : 100;
      used.add(i);
      const extraBase: PragatiSubjectDef = {
        key: `extra-${i}-${norm(name) || i}`,
        name,
        aliases: [name],
        sem1Max: max,
        sem2Max: max,
      };
      rows.push(
        computeSubjectRow(
          schoolCode === "24261004403"
            ? withPrimary403ResultMarks(extraBase, options?.standard)
            : schoolCode === "24261004404"
              ? withUpperPrimaryResultMarks(extraBase, options?.schoolCode)
              : extraBase,
          inp,
          examTerm,
        ),
      );
    }
  }

  // If displaying all terms together and NO subject has any Second Exam data yet,
  // keep વર્ષાન્તે (annual) blank rather than computing partial sem1/1800 totals.
  if (examTerm === "all") {
    const hasAnySem2 = rows.some((r) => r.sem2Obtained != null || r.sem2Absent);
    const hasAnySem1 = rows.some((r) => r.sem1Obtained != null || r.sem1Absent);
    if (hasAnySem1 && !hasAnySem2) {
      return rows.map((r) => ({
        ...r,
        annualObtained: null,
        annualTheory: null,
        annualInternal: null,
        annualGrade: "",
      }));
    }
  }

  return rows;
}

function computeSubjectRow(
  def: PragatiSubjectDef,
  input: PragatiSubjectInput | null,
  examTerm: PragatiExamTermScope = "all",
): PragatiSubjectRow {
  // Prefer live subject max from marks sheet when present (class-wise 50 vs 100).
  // Ignore year-sum values (e.g. 200 = First+Second) — those must not poison
  // પ્રથમ/દ્વિતીય columns that are each out of 100.
  const liveMaxRaw =
    input?.maxMarks != null && Number.isFinite(Number(input.maxMarks)) && Number(input.maxMarks) > 0
      ? Number(input.maxMarks)
      : null;
  const catalogSem =
    def.sem1Max != null && def.sem2Max != null
      ? def.sem1Max
      : def.sem1Max ?? def.sem2Max;
  const liveMax =
    liveMaxRaw == null
      ? null
      : catalogSem != null && liveMaxRaw > catalogSem * 1.25
        ? null
        : liveMaxRaw;
  const sem1Max = def.sem1Max == null ? null : liveMax ?? def.sem1Max;
  const sem2Max = def.sem2Max == null ? null : liveMax ?? def.sem2Max;
  const annualMax =
    sem1Max == null && sem2Max == null
      ? null
      : (sem1Max || 0) + (sem2Max || 0);

  const split1 = combineTheoryInternal(input?.theory1, input?.internal1);
  const split2 = combineTheoryInternal(input?.theory2, input?.internal2);
  let sem1 = split1 ?? cleanMark(input?.first);
  let sem2 = split2 ?? cleanMark(input?.second);
  const fallback = cleanMark(input?.obtained);
  let sem1Theory = cleanMark(input?.theory1);
  let sem1Internal = cleanMark(input?.internal1);
  let sem2Theory = cleanMark(input?.theory2);
  let sem2Internal = cleanMark(input?.internal2);

  let absent1 = Boolean(input?.absent1) && sem1Max != null;
  let absent2 = Boolean(input?.absent2) && sem2Max != null;

  // Single-exam schools often store only scores.exam_1 / marksObtained with
  // first/second null — still show those marks in the active satra column.
  if (sem1 == null && sem2 == null && fallback != null && fallback > 0) {
    if (examTerm === "sem2") sem2 = fallback;
    else sem1 = fallback;
  }

  if (examTerm === "sem1") {
    sem2 = null;
    sem2Theory = null;
    sem2Internal = null;
    absent2 = false;
  } else if (examTerm === "sem2") {
    sem1 = null;
    sem1Theory = null;
    sem1Internal = null;
    absent1 = false;
  }

  // Clamp marks that don't apply. A dash subject must not add into the year total.
  if (sem1Max == null) {
    sem1 = null;
    sem1Theory = null;
    sem1Internal = null;
  }
  if (sem2Max == null) {
    sem2 = null;
    sem2Theory = null;
    sem2Internal = null;
  }

  if (absent1) {
    sem1 = 0;
    sem1Theory = 0;
    sem1Internal = 0;
  }
  if (absent2) {
    sem2 = 0;
    sem2Theory = 0;
    sem2Internal = 0;
  }

  // Only compute વર્ષાન્તે (annual) when viewing "all" AND both applicable terms
  // are present (or it is a legacy annual-only record with fallback marks).
  let annual: number | null = null;
  if (examTerm === "all" && annualMax != null) {
    if (sem1 != null && sem2 != null) {
      annual = sem1 + sem2;
    } else if (sem1Max == null && sem2 != null) {
      annual = sem2;
    } else if (sem2Max == null && sem1 != null) {
      annual = sem1;
    } else if (sem1 == null && sem2 == null && fallback != null) {
      annual = fallback;
    }
  }

  const annualTheory =
    annual == null
      ? null
      : addSplitParts(sem1Theory, sem2Theory, sem1Max != null, sem2Max != null);
  const annualInternal =
    annual == null
      ? null
      : addSplitParts(sem1Internal, sem2Internal, sem1Max != null, sem2Max != null);

  const g1 = absent1 ? "AB" : pragatiGradeFromPercent(pragatiPercent(sem1, sem1Max));
  const g2 = absent2 ? "AB" : pragatiGradeFromPercent(pragatiPercent(sem2, sem2Max));
  const gA =
    annual == null
      ? ""
      : input?.letterGrade?.trim() || pragatiGradeFromPercent(pragatiPercent(annual, annualMax));

  return {
    key: def.key,
    name: def.name,
    sem1Max,
    sem2Max,
    annualMax,
    sem1Obtained: sem1,
    sem2Obtained: sem2,
    annualObtained: annual,
    sem1Theory,
    sem1Internal,
    sem2Theory,
    sem2Internal,
    annualTheory: annualMax == null ? null : annualTheory,
    annualInternal: annualMax == null ? null : annualInternal,
    sem1Grade: g1,
    sem2Grade: g2,
    sem1Absent: absent1,
    sem2Absent: absent2,
    annualGrade: gA,
  };
}

function addSplitParts(
  a: number | null,
  b: number | null,
  aApplies: boolean,
  bApplies: boolean,
): number | null {
  if (!aApplies && !bApplies) return null;
  if (!aApplies) return b;
  if (!bApplies) return a;
  if (a == null && b == null) return null;
  return (a || 0) + (b || 0);
}

export function sumPragatiColumn(
  rows: PragatiSubjectRow[],
  which: "sem1" | "sem2" | "annual",
): PragatiColumnTotals {
  let obtained = 0;
  let max = 0;
  let has = false;

  for (const r of rows) {
    if (which === "sem1") {
      if (r.sem1Max == null) continue;
      max += r.sem1Max;
      if (r.sem1Obtained != null) {
        obtained += r.sem1Obtained;
        has = true;
      }
    } else if (which === "sem2") {
      if (r.sem2Max == null) continue;
      max += r.sem2Max;
      if (r.sem2Obtained != null) {
        obtained += r.sem2Obtained;
        has = true;
      }
    } else {
      if (r.annualMax == null) continue;
      max += r.annualMax;
      if (r.annualObtained != null) {
        obtained += r.annualObtained;
        has = true;
      }
    }
  }

  const percentage = has && max > 0 ? pragatiPercent(obtained, max) : null;
  return {
    obtained: has ? obtained : 0,
    max,
    percentage,
    grade: pragatiGradeFromPercent(percentage),
  };
}

export type PragatiSplitTotals = PragatiColumnTotals & {
  paper: number;
  internal: number;
  paperMax: number;
  internalMax: number;
};

export function sumPragatiSplitColumn(
  rows: PragatiSubjectRow[],
  which: "sem1" | "sem2" | "annual",
): PragatiSplitTotals {
  const base = sumPragatiColumn(rows, which);
  let paper = 0;
  let internal = 0;
  let paperMax = 0;
  let internalMax = 0;
  let has = false;

  for (const r of rows) {
    const applies =
      which === "sem1" ? r.sem1Max != null : which === "sem2" ? r.sem2Max != null : r.annualMax != null;
    if (!applies) continue;
    const t =
      which === "sem1" ? r.sem1Theory : which === "sem2" ? r.sem2Theory : r.annualTheory;
    const i =
      which === "sem1" ? r.sem1Internal : which === "sem2" ? r.sem2Internal : r.annualInternal;
    if (which === "annual") {
      if (r.sem1Max != null) {
        paperMax += UPPER_PRIMARY_PAPER_MAX;
        internalMax += UPPER_PRIMARY_INTERNAL_MAX;
      }
      if (r.sem2Max != null) {
        paperMax += UPPER_PRIMARY_PAPER_MAX;
        internalMax += UPPER_PRIMARY_INTERNAL_MAX;
      }
    } else {
      paperMax += UPPER_PRIMARY_PAPER_MAX;
      internalMax += UPPER_PRIMARY_INTERNAL_MAX;
    }
    if (t != null || i != null) {
      paper += t || 0;
      internal += i || 0;
      has = true;
    }
  }

  return {
    ...base,
    paper: has ? paper : 0,
    internal: has ? internal : 0,
    paperMax,
    internalMax,
  };
}

export function pragatiResultLabel(
  percentage: number | null,
  passPercentage = PRAGATI_PASS_PERCENTAGE,
): string {
  if (percentage == null) return "";
  return percentage + 1e-9 >= passPercentage ? "પાસ" : "નાપાસ";
}

function upperPrimaryPassMarks(max: number): number {
  if (!(max > 0)) return 0;
  return Math.round((UPPER_PRIMARY_404_PASS_OUT_OF_100 / 100) * max);
}

function sessionCell(
  row: PragatiSubjectRow,
  which: "sem1" | "sem2" | "annual",
): { max: number | null; got: number | null; absent: boolean } {
  if (which === "sem1") {
    return { max: row.sem1Max, got: row.sem1Obtained, absent: row.sem1Absent };
  }
  if (which === "sem2") {
    return { max: row.sem2Max, got: row.sem2Obtained, absent: row.sem2Absent };
  }
  return {
    max: row.annualMax,
    got: row.annualObtained,
    absent: row.sem1Absent || row.sem2Absent,
  };
}

/** કુલ ગુણ for 24261004404 standards 6–8: 800 / 1000 / 1800. */
export function sumUpperPrimary404Column(
  rows: PragatiSubjectRow[],
  which: "sem1" | "sem2" | "annual",
): PragatiColumnTotals {
  const counted = rows.filter((row) => UPPER_PRIMARY_404_COUNT_KEYS.has(row.key));
  const base = sumPragatiColumn(counted, which);
  const max = UPPER_PRIMARY_404_TOTALS[which];
  if (base.percentage == null) {
    return { ...base, max, percentage: null, grade: "" };
  }
  const percentage = pragatiPercent(base.obtained, max);
  return {
    ...base,
    max,
    percentage,
    grade: pragatiGradeFromPercent(percentage),
  };
}

/**
 * પાસ only when the session percentage is at least 33
 * and every counted subject with marks is at least 33/100.
 */
export function upperPrimary404ResultLabel(
  rows: PragatiSubjectRow[],
  which: "sem1" | "sem2" | "annual",
  totals: PragatiColumnTotals,
): string {
  if (totals.percentage == null) return "";
  const counted = rows.filter((row) => UPPER_PRIMARY_404_COUNT_KEYS.has(row.key));
  const cellPasses = (cell: { max: number | null; got: number | null; absent: boolean }) => {
    if (cell.max == null) return true;
    if (cell.absent) return false;
    if (cell.got == null) return true;
    return cell.got + 1e-9 >= upperPrimaryPassMarks(cell.max);
  };
  const subjectsPass = counted.every((row) => {
    // Annual pass needs 33/100 in each session that subject is held in.
    if (which === "annual") {
      return cellPasses(sessionCell(row, "sem1")) && cellPasses(sessionCell(row, "sem2"));
    }
    return cellPasses(sessionCell(row, which));
  });
  if (!subjectsPass || totals.percentage + 1e-9 < UPPER_PRIMARY_404_PASS_OUT_OF_100) {
    return "નાપાસ";
  }
  return "પાસ";
}

export type UpperPrimary404TermResult = {
  obtained: number;
  max: number;
  percent: number;
  grade: string;
  result: "pass" | "fail" | "pending";
  resultGu: string;
};

/** First exam (mid1) is પ્રથમ / 800. Final exam is દ્વિતીય / 1000. */
export function upperPrimary404SessionForTerm(term: {
  key?: string | null;
  role?: string | null;
  fieldKey?: string | null;
}): "sem1" | "sem2" {
  const key = String(term.key || "");
  const field = String(term.fieldKey || "");
  if (term.role === "final" || key === "final" || field === "annual" || field === "second") {
    return "sem2";
  }
  return "sem1";
}

/**
 * Pass/fail for the Flutter app (`/api/student-portal` examSummary).
 * Same rules as the web card: 800 / 1000, and 33 out of 100 per counted subject.
 * Returns null for any other school or standard.
 */
export function summarizeUpperPrimary404Term(opts: {
  schoolCode?: string | null;
  standard?: string | null;
  session: "sem1" | "sem2";
  subjects: Array<{
    code?: string | null;
    name: string;
    maxMarks?: number | null;
    marks?: number | null;
    isAbsent?: boolean;
  }>;
}): UpperPrimary404TermResult | null {
  if (!isUpperPrimary404Standard(opts.schoolCode, opts.standard)) return null;
  const inputs: PragatiSubjectInput[] = opts.subjects
    .filter((s) => String(s.name || "").trim())
    .map((s) => ({
      name: s.name,
      code: s.code,
      maxMarks: s.maxMarks ?? 100,
      first: opts.session === "sem1" ? (s.isAbsent ? 0 : s.marks ?? null) : null,
      second: opts.session === "sem2" ? (s.isAbsent ? 0 : s.marks ?? null) : null,
      absent1: opts.session === "sem1" && Boolean(s.isAbsent),
      absent2: opts.session === "sem2" && Boolean(s.isAbsent),
    }));
  const rows = buildPragatiSubjectRows(inputs, {
    schoolCode: opts.schoolCode,
    standard: opts.standard,
    examTerm: opts.session,
  });
  const totals = pragatiSessionTotals(rows, opts.session, opts.schoolCode, opts.standard);
  const pending = totals.percentage == null;
  const passed = totals.result === "પાસ";
  return {
    obtained: totals.obtained,
    max: totals.max,
    percent: totals.percentage ?? 0,
    grade: pending ? "—" : totals.grade || "—",
    result: pending ? "pending" : passed ? "pass" : "fail",
    resultGu: pending ? "" : passed ? "પાસ થાય છે" : "નાપાસ થાય છે",
  };
}

export function pragatiSessionTotals(
  rows: PragatiSubjectRow[],
  which: "sem1" | "sem2" | "annual",
  schoolCode?: string | null,
  standard?: string | null,
): PragatiColumnTotals & { result: string } {
  if (isUpperPrimary404Standard(schoolCode, standard)) {
    const totals = sumUpperPrimary404Column(rows, which);
    return {
      ...totals,
      result: upperPrimary404ResultLabel(rows, which, totals),
    };
  }
  const totals = sumPragatiColumn(rows, which);
  return { ...totals, result: pragatiResultLabel(totals.percentage) };
}

export type UpperPrimaryResultRowLike = {
  remarks: string | null;
  marksObtained: number | null;
  isAbsent: boolean;
  subject?: {
    code?: string | null;
    name?: string | null;
    maxMarks?: number | null;
    sortOrder?: number | null;
  } | null;
};

const UPPER_PRIMARY_404_SLOT_ORDER: Record<string, number> = {
  guj: 0,
  hin: 1,
  eng: 2,
  ss: 3,
  math: 4,
  sci: 5,
  art: 6,
  san: 7,
  "san-misfile": 7,
  comp: 8,
  pe: 9,
  gk: 10,
};

/** Exact line-wise display order from official 24261004404 Std 6–8 પ્રગતિપત્રક. */
export function examSubjectDisplayRank(
  subject?: { code?: string | null; name?: string | null; sortOrder?: number | null } | null,
): number {
  if (!subject) return 9999;
  const slot = upperPrimarySlot(
    { code: subject.code, name: String(subject.name || "") },
    PRAGATI_PATRAK_SUBJECTS,
  );
  if (slot in UPPER_PRIMARY_404_SLOT_ORDER) {
    return UPPER_PRIMARY_404_SLOT_ORDER[slot]!;
  }
  return 100 + (subject.sortOrder ?? 700);
}

/** Whether a subject counts toward 24261004404 Std 6–8 totals in the given session (800 / 1000 / 1800). */
export function upperPrimary404SessionCountsSubject(
  code?: string | null,
  name?: string | null,
  session: "sem1" | "sem2" | "annual" = "sem1",
): boolean {
  const slot = upperPrimarySlot(
    { code: code ?? null, name: String(name || "") },
    PRAGATI_PATRAK_SUBJECTS,
  );
  const key = slot === "san-misfile" ? "san" : slot;
  if (!UPPER_PRIMARY_404_COUNT_KEYS.has(key)) return false;
  if (session === "sem1") return key !== "art" && key !== "pe" && key !== "gk";
  return key !== "gk";
}

/**
 * Extract પ્રથમ (`first`) and દ્વિતીય (`second`) marks from one ExamResult row
 * using the exact same rules as `print-builder.ts` (`splitSemesterMarks`):
 * folds paper + internal, handles orphan `computer_*` keys, and never leaks
 * legacy `ExamResult.marksObtained` into Second Exam when First Exam marks exist
 * without an explicit Second Exam entry.
 */
export function extractUpperPrimary404SubjectInput(
  row: UpperPrimaryResultRowLike,
  meta: ExamTermMeta,
): PragatiSubjectInput | null {
  const name = String(row.subject?.name || "").trim();
  if (!name) return null;
  const code = row.subject?.code ?? null;
  const term = parseTermRemarks(row.remarks);
  const useComputer = isComputerSubject(code, name) && hasComputerExams(meta);

  const comps = useComputer
    ? computerTerms(meta)
    : orderedComponentTerms(meta).filter((examTerm) => !isComputerTerm(examTerm));
  const firstExam = comps[0] || null;
  const secondComponent = comps[1];
  const secondExam: ExamTermDef | null =
    secondComponent &&
    ((secondComponent.maxMarks || 0) > 0 || (secondComponent.internalMax || 0) > 0)
      ? secondComponent
      : useComputer
        ? null
        : finalTerm(meta);

  const theory1 = firstExam ? readTermScore(firstExam, term, null) : null;
  const internal1 = firstExam ? readTermInternalScore(firstExam, term) : null;
  let absent1 = firstExam ? readTermAbsent(firstExam, term) : Boolean(term.absent?.mid1);
  const absent2 = secondExam
    ? readTermAbsent(secondExam, term)
    : Boolean(term.absent?.mid2) || Boolean(term.absent?.final);
  const internal2 = secondExam ? readTermInternalScore(secondExam, term) : null;

  let first = absent1 ? null : combineStoredTermMarks(theory1, internal1);

  if (first == null && !absent1 && isComputerSubject(code, name) && !hasComputerExams(meta)) {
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
      absent1 = Boolean(term.absent?.[orphanKey]);
      first = absent1 ? null : combineStoredTermMarks(paper, internal);
    }
  }

  const hasExplicitSecond = Boolean(
    secondExam &&
      (term.scores?.[secondExam.key] != null ||
        term.scores?.[secondExam.fieldKey] != null ||
        term.second != null ||
        internal2 != null ||
        absent2),
  );
  const hasFirstData = Boolean(
    first != null ||
      absent1 ||
      term.first != null ||
      (firstExam && term.scores?.[firstExam.key] != null),
  );
  const secondFallback =
    hasFirstData && !hasExplicitSecond ? null : (row.marksObtained ?? null);
  const theory2 = secondExam ? readTermScore(secondExam, term, secondFallback) : null;
  const second = absent2 ? null : combineStoredTermMarks(theory2, internal2);

  return {
    name,
    code,
    maxMarks: row.subject?.maxMarks,
    first,
    second,
    absent1,
    absent2,
  };
}

/**
 * Build the exact પ્રગતિપત્રક subject rows from DB `ExamResult` rows for
 * school 24261004404 standards 6–8. Single source of truth shared by
 * student-portal, class-overview, and verification APIs.
 */
export function buildUpperPrimary404SubjectRowsFromResults(
  rows: UpperPrimaryResultRowLike[],
  opts: {
    schoolCode?: string | null;
    standard?: string | null;
    termMeta?: string | ExamTermMeta | null;
    examTerm?: PragatiExamTermScope;
  },
): PragatiSubjectRow[] | null {
  if (!isUpperPrimary404Standard(opts.schoolCode, opts.standard)) return null;
  const meta =
    opts.termMeta && typeof opts.termMeta !== "string"
      ? opts.termMeta
      : parseExamTermMeta(opts.termMeta);
  const sortedRows = [...rows].sort(
    (a, b) => examSubjectDisplayRank(a.subject) - examSubjectDisplayRank(b.subject),
  );
  const inputs = sortedRows
    .map((row) => extractUpperPrimary404SubjectInput(row, meta))
    .filter((item): item is PragatiSubjectInput => item !== null);
  if (!inputs.length) return null;
  return buildPragatiSubjectRows(inputs, {
    schoolCode: opts.schoolCode,
    standard: opts.standard,
    examTerm: opts.examTerm || "all",
  });
}

export function upperPrimary404SessionLabels(
  session: "sem1" | "sem2" | "annual",
  standard?: string | null,
  academicYear?: string | null,
  fallbackExamName?: string | null,
): {
  examName: string;
  examType: string;
  termKey: "mid1" | "mid2" | "final";
  termLabelGu: string;
  termLabelEn: string;
} {
  const std = String(standard || "").trim();
  const yr = String(academicYear || "").trim();
  const suffix = std && yr ? ` — ધોરણ ${std} (${yr})` : std ? ` — ધોરણ ${std}` : "";
  if (session === "sem1") {
    return {
      examName: `પ્રથમ સત્ર${suffix}`,
      examType: "First Semester",
      termKey: "mid1",
      termLabelGu: "પ્રથમ સત્ર",
      termLabelEn: "First Semester",
    };
  }
  if (session === "sem2") {
    return {
      examName: `દ્વિતીય સત્ર${suffix}`,
      examType: "Second Semester",
      termKey: "mid2",
      termLabelGu: "દ્વિતીય સત્ર",
      termLabelEn: "Second Semester",
    };
  }
  return {
    examName: String(fallbackExamName || "").trim() || `વાર્ષિક પરીક્ષા${suffix}`,
    examType: "Annual",
    termKey: "final",
    termLabelGu: "વર્ષાન્તે (વાર્ષિક)",
    termLabelEn: "Annual Exam",
  };
}

export const PRAGATI_SCHOOL_BRAND = {
  trustGu: "શ્રી સાર્વજનિક એજ્યુકેશન મંડળ સંચાલિત",
  nameGu: "શ્રી સાર્વજનિક હાઈસ્કુલ ફોર્ટ-સોનગઢ",
  sectionGu: "પ્રાથમિક વિભાગ - સોનગઢ",
  logoPath: SCHOOL_LOGO_URL,
} as const;
