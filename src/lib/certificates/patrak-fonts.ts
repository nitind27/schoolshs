/** Monthly attendance patrak font sizes in pt — one map per school. */
export type PatrakFontMap = Partial<Record<PatrakFontKey, number>>;

export const PATRAK_FONT_DEFS = [
  { key: "school", labelEn: "School name", labelGu: "શાળાનું નામ", def: 19, min: 12, max: 28 },
  { key: "title", labelEn: "Page title", labelGu: "શીર્ષક", def: 14, min: 10, max: 22 },
  { key: "name", labelEn: "Student name", labelGu: "વિદ્યાર્થી નામ", def: 12.5, min: 8, max: 18 },
  { key: "nameHdr", labelEn: "Name column header", labelGu: "નામ કૉલમ હેડર", def: 14, min: 9, max: 18 },
  { key: "body", labelEn: "Table body", labelGu: "ટેબલ બોડી", def: 8, min: 6, max: 14 },
  { key: "ser", labelEn: "Serial no.", labelGu: "અનુક્રમ", def: 9, min: 6, max: 14 },
  { key: "gr", labelEn: "GR number", labelGu: "જ.ર. નં.", def: 8, min: 6, max: 14 },
  { key: "dob", labelEn: "Date of birth", labelGu: "જન્મ તારીખ", def: 9, min: 6, max: 14 },
  { key: "caste", labelEn: "Caste / category", labelGu: "જાતિ / શ્રેણી", def: 8, min: 6, max: 14 },
  { key: "day", labelEn: "Day marks", labelGu: "દિવસ હાજરી", def: 7, min: 5, max: 12 },
  { key: "vhdr", labelEn: "Vertical headers", labelGu: "ઊભી હેડર", def: 10, min: 7, max: 14 },
  { key: "summary", labelEn: "Summary labels", labelGu: "સારાંશ લેબલ", def: 11, min: 7, max: 16 },
] as const;

export type PatrakFontKey = (typeof PATRAK_FONT_DEFS)[number]["key"];

const KEY_SET = new Set<string>(PATRAK_FONT_DEFS.map((d) => d.key));
const DEF_BY_KEY = Object.fromEntries(PATRAK_FONT_DEFS.map((d) => [d.key, d])) as Record<
  PatrakFontKey,
  (typeof PATRAK_FONT_DEFS)[number]
>;

export function defaultPatrakFonts(): Record<PatrakFontKey, number> {
  const out = {} as Record<PatrakFontKey, number>;
  for (const d of PATRAK_FONT_DEFS) out[d.key] = d.def;
  return out;
}

export function cleanPatrakFonts(input: unknown): PatrakFontMap {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: PatrakFontMap = {};
  for (const [rawKey, value] of Object.entries(input)) {
    if (!KEY_SET.has(rawKey)) continue;
    const key = rawKey as PatrakFontKey;
    const def = DEF_BY_KEY[key];
    const size = Math.round(Number(value) * 2) / 2; // allow .5
    if (!Number.isFinite(size) || size < def.min || size > def.max) continue;
    if (size === def.def) continue; // store only overrides
    out[key] = size;
  }
  return out;
}

export function resolvePatrakFonts(input: unknown): Record<PatrakFontKey, number> {
  const cleaned = cleanPatrakFonts(input);
  const out = defaultPatrakFonts();
  for (const [key, value] of Object.entries(cleaned) as [PatrakFontKey, number][]) {
    out[key] = value;
  }
  return out;
}

/** CSS custom properties for `.patrak-root`. */
export function patrakFontCssVars(fonts: Record<PatrakFontKey, number>): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const d of PATRAK_FONT_DEFS) {
    vars[`--patrak-fs-${d.key}`] = `${fonts[d.key]}pt`;
  }
  return vars;
}
