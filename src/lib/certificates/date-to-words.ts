import {
  dateToWordsGuRegister,
  parseFlexibleDateParts,
} from "@/lib/certificates/gujarati-date";

const onesEn = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const tensEn = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigitsEn(n: number): string {
  if (n < 20) return onesEn[n] ?? String(n);
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${tensEn[t]} ${onesEn[o]}` : tensEn[t];
}

const ordinalOnesEn = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth", "Eleventh", "Twelfth", "Thirteenth", "Fourteenth", "Fifteenth", "Sixteenth", "Seventeenth", "Eighteenth", "Nineteenth"];
const ordinalTensEn = ["", "", "Twentieth", "Thirtieth"];

function dayOrdinalEn(n: number): string {
  if (n < 20) return ordinalOnesEn[n] ?? String(n);
  const t = Math.floor(n / 10);
  const o = n % 10;
  if (o === 0) return ordinalTensEn[t] ?? String(n);
  return `${tensEn[t]} ${ordinalOnesEn[o]}`;
}

function yearWordsEn(y: number): string {
  if (y <= 0 || y > 9999) return String(y);
  const thousands = Math.floor(y / 1000);
  const hundreds = Math.floor((y % 1000) / 100);
  const rest = y % 100;
  const parts: string[] = [];
  if (thousands) parts.push(`${onesEn[thousands]} Thousand`);
  if (hundreds) parts.push(`${onesEn[hundreds]} Hundred`);
  if (rest) parts.push(twoDigitsEn(rest));
  return parts.join(" ");
}

/** DD/MM/YYYY or YYYY-MM-DD → words (en: "Fourth January Two Thousand Fourteen", gu: "ચોથી જાન્યુઆરી બે હજાર ચૌદ") */
export function dateToWords(dateStr: string, lang: "en" | "gu" = "en"): string {
  const parsed = parseFlexibleDateParts(dateStr);
  if (!parsed) return dateStr;
  const { d, m, y } = parsed;

  if (lang === "gu") {
    return dateToWordsGuRegister(`${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`) || dateStr;
  }

  const monthsEn = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${dayOrdinalEn(d)} ${monthsEn[m - 1] || ""} ${yearWordsEn(y)}`.replace(/\s+/g, " ").trim();
}

export function studentFullName(s: {
  firstName: string;
  middleName?: string | null;
  surname: string;
  fatherName?: string | null;
}): string {
  const middle =
    (s.middleName && String(s.middleName).trim()) ||
    (s.fatherName && String(s.fatherName).trim()) ||
    "";
  const weak = !middle || middle === "—" || middle.toUpperCase() === "NA";
  return [s.firstName, weak ? null : middle, s.surname].filter(Boolean).join(" ");
}

export function formatToday(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}
