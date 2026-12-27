import type { LCPrintText } from "@/lib/certificates/lc-bilingual";

export type LCExtraFields = {
  reason: string;
  progress: string;
  conduct: string;
  leavingDate: string;
  admissionDate: string;
  dateOfBirth: string;
  sscExam: string;
  sscSeatNo: string;
  remarks: string;
  outwardNo: string;
};

export type LCDraftData = {
  extra: Partial<LCExtraFields>;
  print: LCPrintText;
  fields: Record<string, string>;
};

const EXTRA_KEYS = new Set<keyof LCExtraFields>([
  "reason",
  "progress",
  "conduct",
  "leavingDate",
  "admissionDate",
  "dateOfBirth",
  "sscExam",
  "sscSeatNo",
  "remarks",
  "outwardNo",
]);

const PRINT_KEYS = new Set<keyof LCPrintText>([
  "nameEn",
  "nameGu",
  "religionCasteEn",
  "religionCasteGu",
  "motherEn",
  "motherGu",
  "birthPlaceEn",
  "birthPlaceGu",
  "nativeEn",
  "nativeGu",
  "dobWordsEn",
  "dobWordsGu",
  "lastSchoolEn",
  "lastSchoolGu",
  "reasonGu",
  "progressGu",
  "conductGu",
  "remarksGu",
]);

const FIELD_KEY_RE = /^[A-Za-z][A-Za-z0-9]{0,48}$/;

function cleanStringRecord(
  input: unknown,
  allowedKeys?: Set<string>,
  maxLen = 2000,
): Record<string, string> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (allowedKeys ? !allowedKeys.has(k) : !FIELD_KEY_RE.test(k)) continue;
    if (typeof v !== "string") continue;
    out[k] = v.slice(0, maxLen);
  }
  return out;
}

export function cleanLcDraftPayload(input: unknown): LCDraftData {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { extra: {}, print: {}, fields: {} };
  }
  const obj = input as Record<string, unknown>;
  return {
    extra: cleanStringRecord(obj.extra, EXTRA_KEYS as Set<string>, 400) as Partial<LCExtraFields>,
    print: cleanStringRecord(obj.print, PRINT_KEYS as Set<string>, 500) as LCPrintText,
    fields: cleanStringRecord(obj.fields, undefined, 2000),
  };
}
