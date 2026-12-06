const GUJARATI_RE = /[\u0A80-\u0AFF]/;

export function isGujaratiScript(text: string): boolean {
  return GUJARATI_RE.test(text);
}

/**
 * Display-only shaping for Gujarati names/print.
 *
 * Noto Sans Gujarati / Nirmala render રુ (U+0AB0 + U+0AC1) as a side ligature
 * (Devanagari-style) that looks wrong next to textbook Gujarati — users read it
 * as a broken/wrong "રૂ". Insert ZWNJ so the ુ matra stays below-base, matching
 * Shruti / Gujarat textbook style (ર‍ુમાના).
 *
 * Do NOT persist ZWNJ into the database — call only when rendering.
 */
export function shapeGujaratiForDisplay(text: string): string {
  const raw = String(text ?? "");
  if (!raw) return "";
  return raw
    .replace(/\u0AB0\u200C\u0AC1/g, "\u0AB0\u0AC1") // idempotent
    .replace(/\u0AB0\u0AC1/g, "\u0AB0\u200C\u0AC1");
}
