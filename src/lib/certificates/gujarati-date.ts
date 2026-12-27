import { toLatinDigits } from "@/lib/digits";

const DAY_ORDINAL_GU: Record<number, string> = {
  1: "પહેલી",
  2: "બીજી",
  3: "ત્રીજી",
  4: "ચોથી",
  5: "પાંચમી",
  6: "છઠી",
  7: "સાતમી",
  8: "આઠમી",
  9: "નવમી",
  10: "દસમી",
  11: "અગિયારમી",
  12: "બારમી",
  13: "તેરમી",
  14: "ચૌદમી",
  15: "પંદરમી",
  16: "સોળમી",
  17: "સત્તરમી",
  18: "અઢારમી",
  19: "ઓગણીસમી",
  20: "વીસમી",
  21: "એકવીસમી",
  22: "બાવીસમી",
  23: "ત્રેવીસમી",
  24: "ચોવીસમી",
  25: "પચ્ચીસમી",
  26: "છવ્વીસમી",
  27: "સત્તાવીસમી",
  28: "અઠ્ઠાવીસમી",
  29: "ઓગણત્રીસમી",
  30: "ત્રીસમી",
  31: "એકત્રીસમી",
};

const MONTHS_GU = [
  "જાન્યુઆરી",
  "ફેબ્રુઆરી",
  "માર્ચ",
  "એપ્રિલ",
  "મે",
  "જૂન",
  "જુલાઈ",
  "ઑગસ્ટ",
  "સપ્ટેમ્બર",
  "ઑક્ટોબર",
  "નવેમ્બર",
  "ડિસેમ્બર",
];

/** Complete 0–99 Gujarati number words so numbers like 26, 27, 98 never turn into "વીસ છ". */
const GU_NUM_0_99: string[] = [
  "શૂન્ય",
  "એક", "બે", "ત્રણ", "ચાર", "પાંચ", "છ", "સાત", "આઠ", "નવ", "દસ",
  "અગિયાર", "બાર", "તેર", "ચૌદ", "પંદર", "સોળ", "સત્તર", "અઢાર", "ઓગણીસ", "વીસ",
  "એકવીસ", "બાવીસ", "ત્રેવીસ", "ચોવીસ", "પચ્ચીસ", "છવ્વીસ", "સત્તાવીસ", "અઠ્ઠાવીસ", "ઓગણત્રીસ", "ત્રીસ",
  "એકત્રીસ", "બત્રીસ", "તેત્રીસ", "ચોત્રીસ", "પાંત્રીસ", "છત્રીસ", "સાડત્રીસ", "આડત્રીસ", "ઓગણચાલીસ", "ચાલીસ",
  "એકતાલીસ", "બેતાલીસ", "તેતાલીસ", "ચુંમાલીસ", "પિસ્તાલીસ", "છેતાલીસ", "સુડતાલીસ", "અડતાલીસ", "ઓગણપચાસ", "પચાસ",
  "એકાવન", "બાવન", "ત્રેપન", "ચોપન", "પંચાવન", "છપ્પન", "સત્તાવન", "અઠ્ઠાવન", "ઓગણસાઠ", "સાઠ",
  "એકસઠ", "બાસઠ", "ત્રેસઠ", "ચોસઠ", "પાંસઠ", "છાસઠ", "સડસઠ", "અડસઠ", "અગણોસિત્તેર", "સિત્તેર",
  "એકોતેર", "બોતેર", "તોતેર", "ચુમોતેર", "પંચોતેર", "છોતેર", "સિત્યોતેર", "ઇઠ્યોતેર", "ઓગણએંસી", "એંસી",
  "એક્યાસી", "બ્યાસી", "ત્યાસી", "ચોર્યાસી", "પંચાસી", "છ્યાસી", "સિત્યાસી", "અઠ્યાસી", "નેવ્યાસી", "નેવું",
  "એકાણું", "બાણું", "ત્રાણું", "ચોરાણું", "પંચાણું", "છન્નું", "સત્તાણું", "અઠ્ઠાણું", "નવ્વાણું",
];

/** Keep figure digits Latin/English 0–9 everywhere in the portal. */
export function toGujaratiDigits(input: string): string {
  return toLatinDigits(input);
}

/** Parse DD/MM/YYYY, DD-MM-YYYY, or YYYY-MM-DD (also handles Gujarati numerals and ISO timestamps). */
export function parseFlexibleDateParts(dateStr: string): { d: number; m: number; y: number } | null {
  const clean = toLatinDigits(String(dateStr || "")).trim();
  if (!clean) return null;
  const dateOnly = clean.includes("T") ? clean.slice(0, 10) : clean;

  const iso = dateOnly.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (iso) {
    const y = parseInt(iso[1], 10);
    const m = parseInt(iso[2], 10);
    const d = parseInt(iso[3], 10);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1800 && y <= 2999) {
      return { d, m, y };
    }
  }

  const dmy = dateOnly.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (dmy) {
    const d = parseInt(dmy[1], 10);
    const m = parseInt(dmy[2], 10);
    const y = parseInt(dmy[3], 10);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1800 && y <= 2999) {
      return { d, m, y };
    }
  }

  const dmy2 = dateOnly.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2})$/);
  if (dmy2) {
    const d = parseInt(dmy2[1], 10);
    const m = parseInt(dmy2[2], 10);
    const yy = parseInt(dmy2[3], 10);
    const y = yy >= 50 ? 1900 + yy : 2000 + yy;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      return { d, m, y };
    }
  }

  return null;
}

/** Normalize pure dates (e.g. 2026-06-08 or 8-6-2026) to strict "08/06/2026" DD/MM/YYYY format. */
export function formatDateDMYSlash(raw?: string | null): string {
  const s = toLatinDigits(String(raw || "")).trim();
  if (!s) return "";
  const p = parseFlexibleDateParts(s);
  if (p) {
    return `${String(p.d).padStart(2, "0")}/${String(p.m).padStart(2, "0")}/${p.y}`;
  }
  // If string starts with a date + suffix e.g. "2026-06-08 (Std 1)", normalize the leading date.
  const lead = s.match(/^(\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})([\s,(-].*)$/);
  if (lead) {
    const lp = parseFlexibleDateParts(lead[1]);
    if (lp) {
      return `${String(lp.d).padStart(2, "0")}/${String(lp.m).padStart(2, "0")}/${lp.y}${lead[2]}`;
    }
  }
  return s;
}

export function numberBelowHundredGu(n: number): string {
  if (n >= 0 && n <= 99) return GU_NUM_0_99[n] ?? String(n);
  return String(n);
}

export function yearToWordsGu(y: number): string {
  if (y >= 2000 && y < 3000) {
    const rest = y - 2000;
    if (rest === 0) return "બે હજાર";
    return `બે હજાર ${numberBelowHundredGu(rest)}`.trim();
  }
  if (y >= 1900 && y < 2000) {
    const rest = y - 1900;
    if (rest === 0) return "ઓગણીસ સો";
    return `ઓગણીસ સો ${numberBelowHundredGu(rest)}`.trim();
  }
  if (y >= 1800 && y < 1900) {
    const rest = y - 1800;
    if (rest === 0) return "અઢાર સો";
    return `અઢાર સો ${numberBelowHundredGu(rest)}`.trim();
  }
  return toGujaratiDigits(String(y));
}

/** DD-MM-YYYY in Latin digits */
export function formatDobFigures(dateStr: string): string {
  const p = parseFlexibleDateParts(dateStr);
  if (!p) return dateStr;
  const dd = String(p.d).padStart(2, "0");
  const mm = String(p.m).padStart(2, "0");
  return `${dd}-${mm}-${p.y}`;
}

/** DD-MM-YYYY figures — Latin digits (portal standard) */
export function formatDobFiguresGu(dateStr: string): string {
  return toLatinDigits(formatDobFigures(dateStr));
}

/** Register-style Gujarati DOB words e.g. સત્તાવીસમી મે બે હજાર બાર */
export function dateToWordsGuRegister(dateStr: string): string {
  const p = parseFlexibleDateParts(dateStr);
  if (!p) return "";
  const dayWord = DAY_ORDINAL_GU[p.d] || `${numberBelowHundredGu(p.d)}મી`;
  const monthWord = MONTHS_GU[p.m - 1] || "";
  const yearWord = yearToWordsGu(p.y);
  return `${dayWord} ${monthWord} ${yearWord}`.replace(/\s+/g, " ").trim();
}

export function dobDisplayFromDate(dateStr: string, customWordsGu?: string) {
  const figures = formatDobFigures(dateStr);
  const figuresGu = formatDobFiguresGu(dateStr);
  const wordsGu = customWordsGu?.trim() || dateToWordsGuRegister(dateStr);
  return { figures, figuresGu, wordsGu };
}

/** Normalize DD/MM/YYYY from date input value YYYY-MM-DD */
export function fromDateInputValue(value: string): string {
  if (!value) return "";
  const [y, m, d] = value.split("-");
  if (!y || !m || !d) return value;
  return `${d.padStart(2, "0")}/${m.padStart(2, "0")}/${y}`;
}

/** Convert DD/MM/YYYY to YYYY-MM-DD for date input */
export function toDateInputValue(dateStr: string): string {
  const p = parseFlexibleDateParts(dateStr);
  if (!p) return "";
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}
