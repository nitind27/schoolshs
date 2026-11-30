import {
  convertTeraToUnicode,
  convertUnicodeToTera,
  looksLikeTeraFont,
} from "./terafont";
import {
  convertHarikrishnaToUnicode,
  looksLikeHarikrishna,
} from "./harikrishna";

export type GujaratiFontProfile =
  | "auto"
  | "terafont"
  | "harikrishna"
  | "sugam";

export const GUJARATI_FONT_PROFILES: Array<{
  id: GujaratiFontProfile;
  labelEn: string;
  labelGu: string;
  descriptionEn: string;
}> = [
  {
    id: "auto",
    labelEn: "Auto-detect",
    labelGu: "આપોઆપ ઓળખ",
    descriptionEn: "Pick TeraFont or Harikrishna from cell text",
  },
  {
    id: "terafont",
    labelEn: "TeraFont (Trilochan / Varun)",
    labelGu: "ટેરાફોન્ટ (ત્રિલોચન / વરુણ)",
    descriptionEn: "Legacy TeraFont ASCII → Unicode",
  },
  {
    id: "harikrishna",
    labelEn: "Harikrishna family (Virat, Nilkanth, …)",
    labelGu: "હરિકૃષ્ણ કુટુંબ (વિરાટ, નીલકંઠ, …)",
    descriptionEn: "Harikrishna / Virat / Ghanshyam / Nilkanth layout",
  },
  {
    id: "sugam",
    labelEn: "Sugam",
    labelGu: "સુગમ",
    descriptionEn: "Sugam variant of Harikrishna layout",
  },
];

function alreadyUnicode(text: string): boolean {
  const gu = (text.match(/[\u0A80-\u0AFF]/g) || []).length;
  const ascii = (text.match(/[A-Za-z]/g) || []).length;
  return gu > 0 && gu >= ascii;
}

function convertWithProfile(text: string, profile: GujaratiFontProfile): string {
  switch (profile) {
    case "terafont":
      return convertTeraToUnicode(text);
    case "harikrishna":
      return convertHarikrishnaToUnicode(text, "harikrishna");
    case "sugam":
      return convertHarikrishnaToUnicode(text, "sugam");
    case "auto": {
      if (looksLikeHarikrishna(text)) {
        return convertHarikrishnaToUnicode(text, "harikrishna");
      }
      if (looksLikeTeraFont(text)) {
        return convertTeraToUnicode(text);
      }
      // Prefer TeraFont for mixed legacy ASCII used in school Excel sheets
      return convertTeraToUnicode(text);
    }
    default:
      return text;
  }
}

/** Convert one cell / string. Skips pure Unicode and pure numbers. */
export function convertLegacyGujarati(
  text: string,
  profile: GujaratiFontProfile = "auto"
): string {
  if (text == null) return text;
  const s = String(text);
  if (!s.trim()) return s;
  if (alreadyUnicode(s)) return s;
  // Keep pure numeric / date-like cells
  if (/^[\d.,\-\/\s:%]+$/.test(s)) return s;
  return convertWithProfile(s, profile);
}

export {
  convertTeraToUnicode,
  convertUnicodeToTera,
  convertHarikrishnaToUnicode,
};
