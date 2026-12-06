"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { DayColumn } from "@/lib/attendance-day-columns";
import { useT } from "@/i18n/locale-provider";
import { toGujaratiDigits } from "@/lib/certificates/gujarati-date";
import {
  GUJARATI_MONTHS,
  PATRAK_GOVT_WAIVER_COUNT,
  isSongadhHsPatrak,
  PATRAK_HS_1112_TYPE_ROWS,
  PATRAK_TYPE_ROWS,
  type AdmissionReportRow,
  type ClassRegisterRow,
  type LeaverReportRow,
  type MonthlyPatrakData,
  type PatrakMovementRow,
} from "@/lib/certificates/types";
import {
  defaultPatrakFonts,
  patrakFontCssVars,
  type PatrakFontKey,
} from "@/lib/certificates/patrak-fonts";

const INK = "#1a5f7a";
const FONT = '"Noto Sans Gujarati", "Noto Sans", Arial, sans-serif';
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

/**
 * Legal portrait 8.5in × 14in (215.9 × 355.6 mm).
 * @page margin 3mm → one sheet = one printed page.
 * Register: left page and right page print as separate Legal portrait sheets.
 */
const LEGAL = {
  margin: "3mm",
  pageW: "215.9mm",
  pageH: "355.6mm",
  /** Printable area inside @page margins */
  w: "209.9mm",
  h: "349.6mm",
  padY: "3mm",
  padX: "3.5mm",
} as const;

function g(n: number | string): string {
  return toGujaratiDigits(String(n));
}

function BG({ b, g: girls }: { b: number | string; g: number | string }) {
  const fmt = (v: number | string) => (v === 0 || v === "" ? "\u00a0" : g(v));
  return (
    <>
      <td className="patrak-c">{fmt(b)}</td>
      <td className="patrak-c">{fmt(girls)}</td>
    </>
  );
}

function NumCell({ v }: { v: number }) {
  return <td className="patrak-c">{v === 0 ? "\u00a0" : g(v)}</td>;
}

function MovementCells({ row }: { row: PatrakMovementRow }) {
  return (
    <>
      <BG b={row.opening.boys} g={row.opening.girls} />
      <NumCell v={row.admittedNew} />
      <NumCell v={row.transferPaid} />
      <NumCell v={row.transferUnpaid} />
      <NumCell v={row.schoolPaid} />
      <NumCell v={row.schoolUnpaid} />
      <NumCell v={row.classPaid} />
      <NumCell v={row.classUnpaid} />
      <BG b={row.closing.boys} g={row.closing.girls} />
    </>
  );
}

/** Default / clamp range for register student rows per left+right spread. */
export const PATRAK_REGISTER_ROWS_DEFAULT = 50;
export const PATRAK_REGISTER_ROWS_MIN = 30;
export const PATRAK_REGISTER_ROWS_MAX = 60;
/** Blank lines after last student (late admission / handwriting). */
export const PATRAK_EMPTY_ROWS_DEFAULT = 5;
export const PATRAK_EMPTY_ROWS_MIN = 0;
export const PATRAK_EMPTY_ROWS_MAX = 40;

const REGISTER_SUMMARY_EXTRA = 10; // 8 day-summary labels + 2 attendance-total rows

function clampRegisterRowsPerPage(n: number): number {
  const v = Math.round(Number(n) || PATRAK_REGISTER_ROWS_DEFAULT);
  return Math.min(PATRAK_REGISTER_ROWS_MAX, Math.max(PATRAK_REGISTER_ROWS_MIN, v));
}

function clampEmptyRows(n: number): number {
  const v = Math.round(Number(n) || 0);
  return Math.min(PATRAK_EMPTY_ROWS_MAX, Math.max(PATRAK_EMPTY_ROWS_MIN, v));
}

function padRegister(rows: ClassRegisterRow[], start: number, count: number): ClassRegisterRow[] {
  const map = new Map(rows.map((r) => [r.serial, r]));
  return Array.from({ length: count }, (_, i) => {
    const serial = start + i;
    return (
      map.get(serial) ?? {
        grNumber: "",
        caste: "",
        category: "",
        dob: "",
        schoolFee: "",
        termFee: "",
        admissionFee: "",
        otherFee: "",
        totalFee: "",
        serial,
        name: "",
        attendance: Array(31).fill(null),
        monthTotal: "",
        prevTotal: "",
        cumulative: "",
        note: "",
      }
    );
  });
}

type RegisterSpreadPage = {
  start: number;
  count: number;
  isLast: boolean;
  leftPageNo: number;
  rightPageNo: number;
};

export type RegisterSpreadOptions = {
  perPage: number;
  /** Extra blank lines after the last real student (default 5). */
  emptyRows?: number;
  /**
   * If true, every page (incl. last) pads to full `perPage` lines.
   * If false, last page = remaining students + `emptyRows` only (no huge empty block).
   */
  fillPage?: boolean;
};

function registerStudentCount(rows: ClassRegisterRow[]): number {
  const maxSerial = rows.reduce((m, r) => Math.max(m, r.serial || 0), 0);
  return Math.max(maxSerial, rows.length, 0);
}

/**
 * Build register spreads from real students + managed empty rows.
 * Middle pages: full `perPage`. Last page: remaining + emptyRows (or full page if fillPage).
 */
function buildRegisterSpreads(
  rows: ClassRegisterRow[],
  opts: number | RegisterSpreadOptions,
): RegisterSpreadPage[] {
  const options: RegisterSpreadOptions =
    typeof opts === "number" ? { perPage: opts } : opts;
  const size = clampRegisterRowsPerPage(options.perPage);
  const emptyRows = clampEmptyRows(options.emptyRows ?? PATRAK_EMPTY_ROWS_DEFAULT);
  const fillPage = options.fillPage === true;
  const students = registerStudentCount(rows);

  // Blank form / no students → one manageable empty sheet
  if (students === 0) {
    const count = fillPage ? size : Math.max(emptyRows, Math.min(size, 20));
    return [
      {
        start: 1,
        count,
        isLast: true,
        leftPageNo: 2,
        rightPageNo: 3,
      },
    ];
  }

  const lineCount = students + emptyRows;
  let totalLines = lineCount;
  if (fillPage) {
    totalLines = Math.max(size, Math.ceil(lineCount / size) * size);
  }

  const pageCount = Math.max(1, Math.ceil(totalLines / size));
  return Array.from({ length: pageCount }, (_, i) => {
    const start = i * size + 1;
    const isLast = i === pageCount - 1;
    const remaining = totalLines - i * size;
    const count = isLast ? Math.min(size, Math.max(1, remaining)) : size;
    return {
      start,
      count,
      isLast,
      leftPageNo: 2 + i * 2,
      rightPageNo: 3 + i * 2,
    };
  });
}

const REGISTER_ROW_H_MM = 5.8;
const REGISTER_COLHDR_MM = 36;
const REGISTER_META_MM = 7;
const REGISTER_FOOT_MM = 5;

/**
 * Stable Legal density: few rows (e.g. 5) keep normal 5.8mm height — never stretch.
 * Only shrink when packing more lines than the page capacity.
 */
function registerLayoutMm(
  studentRows: number,
  withSummary: boolean,
  capacityRows: number = PATRAK_REGISTER_ROWS_DEFAULT,
) {
  const capacity = Math.max(1, capacityRows);
  const summaryExtra = withSummary ? REGISTER_SUMMARY_EXTRA : 0;
  const needSlots = Math.max(1, studentRows + summaryExtra);
  const densitySlots = capacity + summaryExtra;
  const meta = REGISTER_META_MM;
  const foot = REGISTER_FOOT_MM;
  const markers = 6;
  const pads = 6;

  // Under capacity → fixed school-form size (no tall empty rows)
  if (needSlots <= densitySlots) {
    return {
      rowH: REGISTER_ROW_H_MM,
      colHdr: REGISTER_COLHDR_MM,
      meta,
      foot,
    };
  }

  // Overflow only: shrink headers + rows to fit Legal page
  const colHdr = needSlots >= 62 ? 28 : needSlots >= 56 ? 30 : 32;
  const usable = 349.6 - pads - markers - meta - colHdr - foot;
  const rowH = Math.max(3.9, Math.min(REGISTER_ROW_H_MM, usable / needSlots));
  return {
    rowH: Math.round(rowH * 100) / 100,
    colHdr,
    meta,
    foot,
  };
}

function padAdmission(rows: AdmissionReportRow[], n: number): AdmissionReportRow[] {
  const out = [...rows];
  while (out.length < n) out.push({ serial: out.length + 1, grNumber: "", name: "", admissionDate: "", note: "" });
  return out.slice(0, n);
}

function emptyLeaver(serial: number): LeaverReportRow {
  return {
    serial,
    grNumber: "",
    name: "",
    leavingDate: "",
    reason: "",
    standard: "",
    conduct: "",
    feePaid: "",
    outstanding: "",
    note: "",
  };
}

const PATRAK_SUCHNA = [
  "પત્રકમાં વિદ્યાર્થીનાં નામ, અટક, જ. ર. નંબર, ઉંમર, જ્ઞાતિ વગેરે જ. ર. પ્રમાણે જ હોવા જોઈએ.",
  "દરરોજ પહેલા સમયની શરૂઆતમાં હાજરી પુરવી, ત્યારે જે ગેરહાજર હોય તેની જગ્યા ખાલી રાખી તે સમયનાં અંતે તેમની હાજરી પુરવી મોડા આવનાર માટે (D), હાજર માટે (P), રજા વિના ગેરહાજર માટે (A), રજા લઈ ગેરહાજર માટે (L), અને માંદા માટે (S) લખવુ. પછી તે પ્રમાણે હાજરી આ પત્રકમાં, વર્ગના પાટીયા પર અને ડેઈલી બુકમાં ભરવી.",
  "ગયા માસની છેવટેની સંખ્યા અને ચાલુ માસની શરૂઆતની સંખ્યા સરખી રહેવી જોઈએ.",
  "શાળા ફી દરેક મહિનાની બીજી, પાંચમી અને સાતમી તારીખે લેવી. મોડી ફી વીસમી તારીખે અને શાળાના છેલ્લા કાર્ય દિને લેવી. ઉપરની તારીખોએ રજા હોય તો પછી આવતા કાર્ય દિને ફી લેવી. શાળા છોડનાર વિદ્યાર્થીની ફી ગમે તે દિવસે લેવી.",
  "લાગ લગાટ ત્રણ દિવસ રજા વિના ગેરહાજર રહેનાર વિદ્યાર્થીના વાલીને કાર્ડથી ખબર આપવી. અનિયમિત હાજરી ઉપર ખાસ ધ્યાન આપવું.",
  "વર્ગમાં લીધેલી ફી તેજ દિવસે ઓફિસમાં જમા કરાવવી.",
  "મહિનાના છેલ્લા દિવસે આખુ પત્રક તૈયાર કરી ઓફિસમાં આપવું અને નવું પત્રક તૈયાર કરી લેવું. મોડામાં મોડું નવા માસની પાંચમી તારીખ સુધીમાં જુનું પત્રક પુરેપુરું તૈયાર કરી લેવું.",
  "પત્રક અસલ દસ્તાવેજી નોંધ હોય તે ભરવામાં ખુબ કાળજી અને સ્વચ્છતા રાખવી.",
];

function patrakDivision(standard: string, schoolCode?: string | null): string {
  const n = parseInt(standard, 10);
  // 24261004405 Std 11–12 physical form header
  if (isSongadhHsPatrak(standard, schoolCode)) return "મા. વિભાગ, ઉ. મા. વિભાગ";
  if (n >= 11) return "ઉચ્ચતર માધ્યમિક વિભાગ";
  if (n >= 9) return "માધ્યમિક વિભાગ";
  return "પ્રાથમિક વિભાગ";
}

function initLeavers(rows: LeaverReportRow[]): LeaverReportRow[] {
  if (rows.length > 0) {
    return rows.map((r, i) => ({ ...r, serial: i + 1 }));
  }
  return [emptyLeaver(1), emptyLeaver(2), emptyLeaver(3), emptyLeaver(4)];
}

function PageMarker({ n, centered = false }: { n: number; centered?: boolean }) {
  return (
    <div className={`patrak-pg-marker${centered ? " patrak-pg-marker-center" : ""}`}>
      ..{g(n)}..
    </div>
  );
}

const STUDENT_NAME_HDR =
  "વિદ્યાર્થીનું નામ";

const SHEET3_SUMMARY_LABELS = [
  "હાજર સંખ્યા",
  "રજા ઉપર સંખ્યા",
  "માંદગી સંખ્યા",
  "ગેરહાજર સંખ્યા",
  "કુલ સંખ્યા",
  "નવા આવેલાની સંખ્યા",
  "ઉઠી જનારાની સંખ્યા",
  "એકંદરે સંખ્યા",
] as const;

type Sheet3SummaryKey =
  | "present"
  | "leave"
  | "sick"
  | "absent"
  | "total"
  | "newIn"
  | "leftOut"
  | "overall";

const SHEET3_SUMMARY_KEYS: Sheet3SummaryKey[] = [
  "present",
  "leave",
  "sick",
  "absent",
  "total",
  "newIn",
  "leftOut",
  "overall",
];

function dayInMonth(dateStr: string, month: number, year: number): number | null {
  const raw = (dateStr || "").trim();
  if (!raw) return null;
  let d = 0;
  let m = 0;
  let y = 0;
  const gb = raw.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  const iso = raw.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (gb) {
    d = parseInt(gb[1], 10);
    m = parseInt(gb[2], 10);
    y = parseInt(gb[3], 10);
  } else if (iso) {
    y = parseInt(iso[1], 10);
    m = parseInt(iso[2], 10);
    d = parseInt(iso[3], 10);
  } else {
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return null;
    d = dt.getDate();
    m = dt.getMonth() + 1;
    y = dt.getFullYear();
  }
  if (m !== month || y !== year || d < 1 || d > 31) return null;
  return d;
}

function buildSheet3DaySummaries(
  students: ClassRegisterRow[],
  admissions: AdmissionReportRow[],
  leavers: LeaverReportRow[],
  month: string,
  year: string
): Record<Sheet3SummaryKey, (number | null)[]> {
  const monthNum = parseInt(month, 10);
  const yearNum = parseInt(year, 10);
  const empty = () => Array.from({ length: 31 }, () => null as number | null);
  const out: Record<Sheet3SummaryKey, (number | null)[]> = {
    present: empty(),
    leave: empty(),
    sick: empty(),
    absent: empty(),
    total: empty(),
    newIn: empty(),
    leftOut: empty(),
    overall: empty(),
  };

  const newByDay = Array.from({ length: 31 }, () => 0);
  const leftByDay = Array.from({ length: 31 }, () => 0);
  for (const a of admissions) {
    const day = dayInMonth(a.admissionDate, monthNum, yearNum);
    if (day) newByDay[day - 1] += 1;
  }
  for (const l of leavers) {
    const day = dayInMonth(l.leavingDate, monthNum, yearNum);
    if (day) leftByDay[day - 1] += 1;
  }

  for (let i = 0; i < 31; i++) {
    let present = 0;
    let absent = 0;
    let marked = 0;
    for (const r of students) {
      if (r.held) continue;
      const mark = (r.attendance[i] || "").toString().trim().toUpperCase();
      if (mark === "P" || mark === "H") {
        present += 1;
        marked += 1;
      } else if (mark === "A") {
        absent += 1;
        marked += 1;
      }
    }
    const newIn = newByDay[i];
    const leftOut = leftByDay[i];
    if (marked === 0 && newIn === 0 && leftOut === 0) continue;
    out.present[i] = present;
    out.absent[i] = absent;
    out.total[i] = present + absent;
    out.newIn[i] = newIn;
    out.leftOut[i] = leftOut;
    out.overall[i] = present + absent + newIn - leftOut;
  }
  return out;
}

function fmtSummaryCount(v: number | null | undefined): string {
  if (v == null) return "";
  return g(v);
}

/** Editable ...... blank in vertical headers — type number, shows Gujarati digits. */
function HdrDots({
  value,
  onChange,
  width = 4,
}: {
  value: string;
  onChange: (latinDigits: string) => void;
  width?: number;
}) {
  const display = value ? g(value) : "";
  return (
    <input
      className={`patrak-hdr-dots-inp${value ? " has-val" : ""}`}
      value={display}
      placeholder={".".repeat(width)}
      inputMode="numeric"
      maxLength={width}
      size={width}
      aria-label="દિવસ સંખ્યા"
      onChange={(e) => {
        const next = e.target.value
          .split("")
          .map((ch) => {
            const gi = "૦૧૨૩૪૫૬૭૮૯".indexOf(ch);
            if (gi >= 0) return String(gi);
            return /\d/.test(ch) ? ch : "";
          })
          .join("")
          .slice(0, width);
        onChange(next);
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

function countMarkedDays(rows: ClassRegisterRow[]): number {
  let n = 0;
  for (let d = 0; d < 31; d++) {
    if (rows.some((r) => {
      const v = r.attendance[d];
      return v != null && String(v).trim() !== "";
    })) n += 1;
  }
  return n;
}

function useAttendanceDayBlanks(rows: ClassRegisterRow[], month: string, year: string) {
  const monthNum = parseInt(month, 10) || 1;
  const yearNum = parseInt(year, 10) || new Date().getFullYear();
  const calendarDays = new Date(yearNum, monthNum, 0).getDate();
  const marked = countMarkedDays(rows);
  const defaultMonth = String(marked > 0 ? marked : calendarDays);
  const maxPrev = rows.reduce((m, r) => {
    const n = parseInt(String(r.prevTotal || ""), 10);
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  const maxCum = rows.reduce((m, r) => {
    const n = parseInt(String(r.cumulative || ""), 10);
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);

  const [monthDays, setMonthDays] = useState(defaultMonth);
  const [prevDays, setPrevDays] = useState(maxPrev > 0 ? String(maxPrev) : "");
  const [cumDays, setCumDays] = useState(
    maxCum > 0 ? String(maxCum) : maxPrev > 0 ? String(maxPrev + Number(defaultMonth)) : ""
  );

  useEffect(() => {
    setMonthDays(defaultMonth);
    setPrevDays(maxPrev > 0 ? String(maxPrev) : "");
    setCumDays(
      maxCum > 0 ? String(maxCum) : maxPrev > 0 ? String(maxPrev + Number(defaultMonth)) : ""
    );
  }, [defaultMonth, maxPrev, maxCum]);

  return { monthDays, setMonthDays, prevDays, setPrevDays, cumDays, setCumDays };
}

const RIGHT_BODY_COLS = 31 + 1 + 3 + 1; // days | ser | 3 totals | note
const LEFT_SHEET2_COLS = 10; // gr caste dob 4fees cat ser name
const LEFT_SHEET3_COLS = 12; // gr caste dob 5fees cat sign ser name

/**
 * Legal portrait: LEFT + RIGHT as separate print pages.
 * Screen: joint open-book. Print: joinable single sheets.
 */
function RegisterSpread({
  rows,
  variant,
  leftPageNo,
  rightPageNo,
  monthName,
  standard,
  section,
  yearShort,
  month,
  year,
  summaryStudents = [],
  admissions = [],
  leavers = [],
  dayMessages = {},
  capacityRows = PATRAK_REGISTER_ROWS_DEFAULT,
}: {
  rows: ClassRegisterRow[];
  variant: "sheet2" | "sheet3";
  leftPageNo: number;
  rightPageNo: number;
  monthName: string;
  standard: string;
  section: string;
  yearShort: string;
  month: string;
  year: string;
  summaryStudents?: ClassRegisterRow[];
  admissions?: AdmissionReportRow[];
  leavers?: LeaverReportRow[];
  dayMessages?: Record<number, string>;
  /** Target students/page — keeps row height stable when sheet has fewer lines. */
  capacityRows?: number;
}) {
  const isSheet3 = variant === "sheet3";
  const leftCols = isSheet3 ? LEFT_SHEET3_COLS : LEFT_SHEET2_COLS;
  const layout = registerLayoutMm(rows.length, isSheet3, capacityRows);
  const pageStyle = {
    ["--patrak-row-h" as string]: `${layout.rowH}mm`,
    ["--patrak-colhdr-h" as string]: `${layout.colHdr}mm`,
    ["--patrak-meta-h" as string]: `${layout.meta}mm`,
    ["--patrak-foot-h" as string]: `${layout.foot}mm`,
    ["--patrak-hdr-h" as string]: `calc(${layout.meta}mm + ${layout.colHdr}mm)`,
  } as CSSProperties;
  const { monthDays, setMonthDays, prevDays, setPrevDays, cumDays, setCumDays } =
    useAttendanceDayBlanks(rows, month, year);

  const daySummaries = isSheet3
    ? buildSheet3DaySummaries(
        summaryStudents.length ? summaryStudents : rows,
        admissions,
        leavers,
        month,
        year
      )
    : null;

  const attTotalLabels = [
    `છેલ્લા માસ સુધીની કુલ ${prevDays ? g(prevDays) : "...."} હાજરી`,
    `આ માસના કુલ ${monthDays ? g(monthDays) : "...."} દિવસોની હાજરી`,
  ];

  return (
    <div className="patrak-spread-wrap">
      <div className="patrak-screen-label no-print">
        {"\u0AAA\u0ABE\u0AA8\u0AC1\u0A82"} {g(leftPageNo)}–{g(rightPageNo)} — જોડેલું (ડાબું | જમણું) · {g(rows.length)} પંક્તિ · પ્રિન્ટમાં અલગ પાનાં
      </div>
      <div className="patrak-day-edit no-print">
        <label>
          આ માસના દિવસ
          <HdrDots value={monthDays} onChange={setMonthDays} width={4} />
        </label>
        <label>
          છેલ્લા માસ સુધી
          <HdrDots value={prevDays} onChange={setPrevDays} width={4} />
        </label>
        <label>
          અંત સુધી કુલ
          <HdrDots value={cumDays} onChange={setCumDays} width={4} />
        </label>
      </div>

      <div className="patrak-spread-join">
      {/* ── LEFT page (student / fee columns) ── */}
      <div
        className="patrak-sheet patrak-portrait patrak-reg-page patrak-reg-left-sheet"
        style={pageStyle}
      >
        <div className="patrak-spread-markers patrak-spread-markers-single">
          <PageMarker n={leftPageNo} centered />
        </div>
        <table className="patrak-tbl patrak-unified patrak-reg-left-only">
          <colgroup>
            <col className="patrak-lc-gr" />
            <col className="patrak-lc-caste" />
            <col className="patrak-lc-dob" />
            <col className="patrak-lc-fee" />
            <col className="patrak-lc-fee" />
            <col className="patrak-lc-fee" />
            <col className="patrak-lc-fee" />
            {isSheet3 && <col className="patrak-lc-date" />}
            <col className="patrak-lc-cat" />
            {isSheet3 && <col className="patrak-lc-sign" />}
            <col className="patrak-lc-ser" />
            <col className="patrak-lc-name" />
          </colgroup>
          <thead>
            <tr className="patrak-reg-h1">
              <th rowSpan={2} className="patrak-w-gr patrak-vhdr"><span>{"\u0A9C\u0AA8\u0AB0\u0AB2 \u0AB0\u0A9C\u0AC0\u0AB8\u0ACD\u0A9F\u0AB0 \u0AA8\u0A82\u0AAC\u0AB0"}</span></th>
              <th rowSpan={2} className="patrak-vhdr patrak-w-caste"><span>{"\u0A9C\u0ACD\u0A9E\u0ABE\u0AA4\u0ABF"}</span></th>
              <th rowSpan={2} className="patrak-w-dob patrak-vhdr"><span>{"\u0A9C\u0AA8\u0ACD\u0AAE \u0AA4\u0ABE\u0AB0\u0AC0\u0A96"}</span></th>
              <th colSpan={isSheet3 ? 5 : 4} className="patrak-fee-group">{"\u0AAE\u0AB3\u0AC7\u0AB2\u0AC0 \u0AAB\u0AC0"}</th>
              <th rowSpan={2} className="patrak-vhdr patrak-w-cat"><span>{"\u0A95\u0AC7\u0A9F\u0AC7\u0A97\u0AB0\u0AC0"}</span></th>
              {isSheet3 && (
                <th rowSpan={2} className="patrak-vhdr patrak-w-sign"><span>{"\u0AAB\u0AC0 \u0AB2\u0AC7\u0AA8\u0ABE\u0AB0\u0AA8\u0AC0 \u0AB8\u0AB9\u0AC0"}</span></th>
              )}
              <th rowSpan={2} className="patrak-w-ser patrak-vhdr"><span>{"\u0A95\u0ACD\u0AB0\u0AAE\u0ABE\u0A82\u0A95"}</span></th>
              <th rowSpan={2} className="patrak-w-name patrak-name-hdr">{STUDENT_NAME_HDR}</th>
            </tr>
            <tr className="patrak-reg-h2">
              <th className="patrak-vhdr patrak-fee-sub"><span>{"\u0AB8\u0AA4\u0ACD\u0AB0 \u0AAB\u0AC0"}</span></th>
              <th className="patrak-vhdr patrak-fee-sub"><span>{"\u0AA6\u0ABE\u0A96\u0AB2 \u0AAB\u0AC0"}</span></th>
              <th className="patrak-vhdr patrak-fee-sub"><span>{"\u0A85\u0AA8\u0ACD\u0AAF \u0AAB\u0AC0"}</span></th>
              <th className="patrak-vhdr patrak-fee-sub"><span>{"\u0A95\u0AC1\u0AB2"}</span></th>
              {isSheet3 && (
                <th className="patrak-vhdr patrak-fee-sub patrak-w-date"><span>{"\u0AA4\u0ABE\u0AB0\u0AC0\u0A96"}</span></th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`L-${r.serial}`}>
                <td>{r.grNumber ? g(r.grNumber) : ""}</td>
                <td className="patrak-c patrak-caste-cell" title={r.caste}>
                  <span className="patrak-caste-txt">{r.caste}</span>
                </td>
                <td className="patrak-dob-cell">{r.dob ? g(r.dob) : ""}</td>
                <td>{r.termFee ? g(r.termFee) : ""}</td>
                <td>{r.admissionFee ? g(r.admissionFee) : ""}</td>
                <td>{r.otherFee ? g(r.otherFee) : ""}</td>
                <td>{r.totalFee ? g(r.totalFee) : ""}</td>
                {isSheet3 && <td />}
                <td className="patrak-c patrak-cat-cell">{r.category}</td>
                {isSheet3 && <td />}
                <td className="patrak-c patrak-ser-cell">{g(r.serial)}</td>
                <td className="patrak-name-cell font-gujarati" title={r.held ? "Inactive" : undefined}>{r.name}</td>
              </tr>
            ))}
            {isSheet3 &&
              SHEET3_SUMMARY_LABELS.map((label) => (
                <tr key={`L-${label}`} className="patrak-summary-row">
                  {Array.from({ length: leftCols - 1 }, (_, i) => (
                    <td key={i} />
                  ))}
                  <td className="patrak-name-cell patrak-summary-lbl font-gujarati">{label}</td>
                </tr>
              ))}
            {isSheet3 &&
              attTotalLabels.map((label) => (
                <tr key={`L-att-${label}`} className="patrak-summary-row">
                  {Array.from({ length: leftCols - 1 }, (_, i) => (
                    <td key={i} />
                  ))}
                  <td className="patrak-name-cell patrak-summary-lbl font-gujarati">{label}</td>
                </tr>
              ))}
          </tbody>
          <tfoot>
            {isSheet3 ? (
              <tr>
                {Array.from({ length: leftCols - 1 }, (_, i) => (
                  <td key={i} />
                ))}
                <td className="patrak-name-cell patrak-foot-lbl patrak-summary-lbl font-gujarati">
                  {"\u0A95\u0AC1\u0AB2 \u0AB8\u0AB0\u0AB5\u0ABE\u0AB3\u0ACB"}
                </td>
              </tr>
            ) : (
              <tr>
                <td colSpan={leftCols - 1} className="patrak-foot-lbl">
                  {"\u0A95\u0AC1\u0AB2 \u0AB8\u0AB0\u0AB5\u0ABE\u0AB3\u0ACB"}
                </td>
                <td className="patrak-foot-lbl patrak-c">{"\u0AA4\u0ABE\u0AB0\u0AC0\u0A96"}</td>
              </tr>
            )}
          </tfoot>
        </table>
      </div>
      <div className="patrak-join-fold" aria-hidden />

      {/* ── RIGHT page (attendance days) ── */}
      <div
        className="patrak-sheet patrak-portrait patrak-reg-page patrak-reg-right-sheet"
        style={pageStyle}
      >
        <div className="patrak-spread-markers patrak-spread-markers-single">
          <PageMarker n={rightPageNo} centered />
        </div>
        <table className="patrak-tbl patrak-unified patrak-reg-right-only">
          <colgroup>
            {DAYS.map((d) => (
              <col key={d} className="patrak-col-day" />
            ))}
            <col className="patrak-col-ser" />
            <col className="patrak-col-sum" />
            <col className="patrak-col-sum" />
            <col className="patrak-col-sum" />
            <col className="patrak-col-note" />
          </colgroup>
          <thead>
            <tr className="patrak-reg-h1">
              <th colSpan={RIGHT_BODY_COLS} className="patrak-reg-hdr-cell">
                {"\u0AAE\u0ABE\u0AB9\u0AC7"} <span className="patrak-ul patrak-ul-md">{monthName || "\u00a0".repeat(6)}</span>
                {" "}{"\u0AE8\u0AE6"}<span className="patrak-ul">{yearShort || "\u00a0\u00a0"}</span>
                {" "}{"\u0AB9\u0ABE\u0A9C\u0AB0\u0AC0"}
                {" "}{"\u0AA7\u0ACB\u0AB0\u0AA3"} <span className="patrak-ul">{g(standard) || "\u00a0\u00a0"}</span>
                {" "}{"\u0AB5\u0AB0\u0ACD\u0A97"} <span className="patrak-ul">{section || "\u00a0\u00a0"}</span>
              </th>
            </tr>
            <tr className="patrak-reg-h2">
              {DAYS.map((d) => (
                <th key={d} className={`patrak-day-h${dayMessages[d] ? " patrak-day-off" : ""}`}>{g(d)}</th>
              ))}
              <th className="patrak-w-ser patrak-vhdr"><span>{"\u0A95\u0ACD\u0AB0\u0AAE\u0ABE\u0A82\u0A95"}</span></th>
              <th className="patrak-vhdr patrak-w-sum">
                <span className="patrak-vstack">
                  {"\u0A86 \u0AAE\u0ABE\u0AB8\u0AA8\u0ABE \u0A95\u0AC1\u0AB2 "}
                  {monthDays ? g(monthDays) : "...."}
                  {" \u0AA6\u0ABF\u0AB5\u0AB8\u0ACB\u0AA8\u0AC0 \u0AB9\u0ABE\u0A9C\u0AB0\u0AC0"}
                </span>
              </th>
              <th className="patrak-vhdr patrak-w-sum">
                <span className="patrak-vstack">
                  {"\u0A9B\u0AC7\u0AB2\u0ACD\u0AB2\u0ABE \u0AAE\u0ABE\u0AB8 \u0AB8\u0AC1\u0AA7\u0AC0\u0AA8\u0AC0 \u0A95\u0AC1\u0AB2 "}
                  {prevDays ? g(prevDays) : "...."}
                  {" \u0AB9\u0ABE\u0A9C\u0AB0\u0AC0"}
                </span>
              </th>
              <th className="patrak-vhdr patrak-w-sum">
                <span className="patrak-vstack">
                  {"\u0A86 \u0AAE\u0ABE\u0AB8\u0AA8\u0ABE \u0A85\u0A82\u0AA4 \u0AB8\u0AC1\u0AA7\u0AC0\u0AA8\u0AC0 \u0A95\u0AC1\u0AB2 "}
                  {cumDays ? g(cumDays) : "...."}
                  {" \u0AB9\u0ABE\u0A9C\u0AB0\u0AC0"}
                </span>
              </th>
              <th className="patrak-w-note patrak-vhdr"><span>{"\u0AA8\u0ACB\u0A82\u0AA7"}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, rowIndex) => (
              <tr key={`R-${r.serial}`}>
                {DAYS.map((d) => {
                  const banner = dayMessages[d];
                  if (banner) {
                    if (rowIndex > 0) return null;
                    return (
                      <td key={d} rowSpan={rows.length} className="patrak-day-c patrak-day-banner">
                        <span className="patrak-day-banner-text">{banner}</span>
                      </td>
                    );
                  }
                  return (
                    <td key={d} className="patrak-day-c">{r.attendance[d - 1] || ""}</td>
                  );
                })}
                <td className="patrak-c patrak-ser-cell">{g(r.serial)}</td>
                <td className="patrak-c">{r.monthTotal ? g(r.monthTotal) : ""}</td>
                <td className="patrak-c">{r.prevTotal ? g(r.prevTotal) : ""}</td>
                <td className="patrak-c">{r.cumulative ? g(r.cumulative) : ""}</td>
                <td>{r.note}</td>
              </tr>
            ))}
            {isSheet3 &&
              SHEET3_SUMMARY_LABELS.map((label, idx) => {
                const key = SHEET3_SUMMARY_KEYS[idx];
                const dayVals = daySummaries?.[key] ?? [];
                return (
                  <tr key={`R-${label}`} className="patrak-summary-row">
                    {DAYS.map((d) => (
                      <td key={d} className="patrak-day-c patrak-c">
                        {fmtSummaryCount(dayVals[d - 1])}
                      </td>
                    ))}
                    <td className="patrak-c patrak-ser-cell" />
                    <td />
                    <td />
                    <td />
                    <td />
                  </tr>
                );
              })}
            {isSheet3 && (
              <>
                <tr className="patrak-summary-row">
                  {DAYS.map((d) => (
                    <td key={d} className="patrak-day-c" />
                  ))}
                  <td className="patrak-c patrak-ser-cell" />
                  <td />
                  <td className="patrak-c">{prevDays ? g(prevDays) : ""}</td>
                  <td />
                  <td />
                </tr>
                <tr className="patrak-summary-row">
                  {DAYS.map((d) => (
                    <td key={d} className="patrak-day-c" />
                  ))}
                  <td className="patrak-c patrak-ser-cell" />
                  <td className="patrak-c">{monthDays ? g(monthDays) : ""}</td>
                  <td />
                  <td />
                  <td />
                </tr>
              </>
            )}
          </tbody>
          <tfoot>
            <tr>
              {DAYS.map((d) => (
                <td key={d} className="patrak-day-f patrak-c">{g(d)}</td>
              ))}
              <td colSpan={5} />
            </tr>
          </tfoot>
        </table>
      </div>
      </div>
    </div>
  );
}

function CellInput({
  value,
  onChange,
  placeholder = "",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <input
      className="patrak-cell-inp"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function LeaversReportTable({
  initialRows,
}: {
  initialRows: LeaverReportRow[];
}) {
  const [rows, setRows] = useState(() => initLeavers(initialRows));

  const update = (index: number, field: keyof LeaverReportRow, value: string) => {
    setRows((prev) =>
      prev.map((r, i) => (i === index ? { ...r, [field]: value, serial: i + 1 } : { ...r, serial: i + 1 }))
    );
  };

  const addRow = () => {
    setRows((prev) => [...prev, emptyLeaver(prev.length + 1)]);
  };

  const removeRow = (index: number) => {
    setRows((prev) => {
      if (prev.length <= 1) return [emptyLeaver(1)];
      return prev.filter((_, i) => i !== index).map((r, i) => ({ ...r, serial: i + 1 }));
    });
  };

  return (
    <div className="patrak-lev-wrap">
      <div className="patrak-sec-head no-print">
        <h3 className="patrak-sec-title patrak-sec-title-inline">શાળા છોડી ગયેલ વિદ્યાર્થીઓનો અહેવાલ</h3>
        <button type="button" className="patrak-add-row" onClick={addRow}>
          <span className="patrak-add-ico" aria-hidden>+</span>
          પંક્તિ ઉમેરો
        </button>
      </div>
      <h3 className="patrak-sec-title print-only">શાળા છોડી ગયેલ વિદ્યાર્થીઓનો અહેવાલ</h3>

      <table className="patrak-tbl patrak-lev">
        <thead>
          <tr>
            <th className="patrak-w-ser2">અનુક્રમ નંબર</th>
            <th className="patrak-w-gr2">જ.ર. નંબર</th>
            <th>વિદ્યાર્થીનું નામ</th>
            <th className="patrak-w-date2">શાળા છોડ્યાની તારીખ</th>
            <th>શાળા છોડ્યાનું કારણ</th>
            <th className="patrak-vhdr patrak-w-sm"><span>અભ્યાસ</span></th>
            <th className="patrak-vhdr patrak-w-sm"><span>વર્તણૂંક</span></th>
            <th className="patrak-vhdr patrak-w-lev"><span>ફી ભરી કે નહી?</span></th>
            <th className="patrak-vhdr patrak-w-lev"><span>બાકી નીકળતી રકમ</span></th>
            <th className="patrak-w-note2">નોંધ</th>
            <th className="patrak-w-act no-print"> </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`lev-${i}`}>
              <td className="patrak-c">{g(r.serial)}</td>
              <td><CellInput value={r.grNumber} onChange={(v) => update(i, "grNumber", v)} /></td>
              <td><CellInput value={r.name} onChange={(v) => update(i, "name", v)} /></td>
              <td><CellInput value={r.leavingDate} onChange={(v) => update(i, "leavingDate", v)} placeholder="dd/mm/yyyy" /></td>
              <td><CellInput value={r.reason} onChange={(v) => update(i, "reason", v)} /></td>
              <td><CellInput value={r.standard} onChange={(v) => update(i, "standard", v)} /></td>
              <td><CellInput value={r.conduct} onChange={(v) => update(i, "conduct", v)} /></td>
              <td><CellInput value={r.feePaid} onChange={(v) => update(i, "feePaid", v)} /></td>
              <td><CellInput value={r.outstanding} onChange={(v) => update(i, "outstanding", v)} /></td>
              <td><CellInput value={r.note} onChange={(v) => update(i, "note", v)} /></td>
              <td className="patrak-c no-print">
                <button
                  type="button"
                  className="patrak-del-row"
                  onClick={() => removeRow(i)}
                  title="પંક્તિ કાઢો"
                  aria-label="પંક્તિ કાઢો"
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <button type="button" className="patrak-add-row patrak-add-row-below no-print" onClick={addRow}>
        <span className="patrak-add-ico" aria-hidden>+</span>
        નવી પંક્તિ ઉમેરો
      </button>
    </div>
  );
}

export function MonthlyAttendancePatrakView({
  data,
  registerRows = [],
  admissions = [],
  leavers = [],
  fonts,
  printMode = "attendance",
  schoolCode,
  registerRowsPerPage = PATRAK_REGISTER_ROWS_DEFAULT,
  registerEmptyRows = PATRAK_EMPTY_ROWS_DEFAULT,
  registerFillPage = false,
}: {
  data: MonthlyPatrakData;
  registerRows?: ClassRegisterRow[];
  admissions?: AdmissionReportRow[];
  leavers?: LeaverReportRow[];
  fonts?: Record<PatrakFontKey, number>;
  /** `blank` = empty day marks / totals for handwritten fill; print uses same. */
  printMode?: "attendance" | "blank";
  schoolCode?: string | null;
  /** Student detail rows per register spread (left+right). Default 50. */
  registerRowsPerPage?: number;
  /** Blank lines after last student on the last sheet. */
  registerEmptyRows?: number;
  /** Pad every sheet (incl. last) to full rows-per-page. */
  registerFillPage?: boolean;
}) {
  const resolvedFonts = fonts || defaultPatrakFonts();
  const fontVars = patrakFontCssVars(resolvedFonts);
  const hs1112Form = isSongadhHsPatrak(data.standard, schoolCode);
  const typeRows = hs1112Form ? PATRAK_HS_1112_TYPE_ROWS : PATRAK_TYPE_ROWS;
  /** Force live sizes — plain CSS vars were losing to later !important rules. */
  const liveFontCss = `
.patrak-root[data-patrak-fonts="1"]{
  --patrak-fs-school:${resolvedFonts.school}pt;
  --patrak-fs-title:${resolvedFonts.title}pt;
  --patrak-fs-name:${resolvedFonts.name}pt;
  --patrak-fs-nameHdr:${resolvedFonts.nameHdr}pt;
  --patrak-fs-body:${resolvedFonts.body}pt;
  --patrak-fs-ser:${resolvedFonts.ser}pt;
  --patrak-fs-gr:${resolvedFonts.gr}pt;
  --patrak-fs-dob:${resolvedFonts.dob}pt;
  --patrak-fs-caste:${resolvedFonts.caste}pt;
  --patrak-fs-day:${resolvedFonts.day}pt;
  --patrak-fs-vhdr:${resolvedFonts.vhdr}pt;
  --patrak-fs-summary:${resolvedFonts.summary}pt;
}
.patrak-root[data-patrak-fonts="1"] .patrak-head-school{font-size:${resolvedFonts.school}pt !important;}
.patrak-root[data-patrak-fonts="1"] .patrak-title,
.patrak-root[data-patrak-fonts="1"] .patrak-head .patrak-title{font-size:${resolvedFonts.title}pt !important;}
.patrak-root[data-patrak-fonts="1"] .patrak-name-hdr,
.patrak-root[data-patrak-fonts="1"] .patrak-unified .patrak-name-hdr{font-size:${resolvedFonts.nameHdr}pt !important;}
.patrak-root[data-patrak-fonts="1"] .patrak-name-cell,
.patrak-root[data-patrak-fonts="1"] .patrak-unified .patrak-name-cell,
.patrak-root[data-patrak-fonts="1"] .patrak-reg-left-page tbody td.patrak-name-cell{font-size:${resolvedFonts.name}pt !important;}
.patrak-root[data-patrak-fonts="1"] .patrak-reg-left-page,
.patrak-root[data-patrak-fonts="1"] .patrak-reg-left-page tbody td{font-size:${resolvedFonts.body}pt !important;}
.patrak-root[data-patrak-fonts="1"] .patrak-reg-left-page tbody td.patrak-name-cell{font-size:${resolvedFonts.name}pt !important;}
.patrak-root[data-patrak-fonts="1"] .patrak-ser-cell,
.patrak-root[data-patrak-fonts="1"] .patrak-unified td.patrak-ser-cell{font-size:${resolvedFonts.ser}pt !important;}
.patrak-root[data-patrak-fonts="1"] .patrak-unified td.patrak-dob-cell{font-size:${resolvedFonts.dob}pt !important;}
.patrak-root[data-patrak-fonts="1"] .patrak-unified td.patrak-caste-cell,
.patrak-root[data-patrak-fonts="1"] .patrak-unified td.patrak-cat-cell{font-size:${resolvedFonts.caste}pt !important;}
.patrak-root[data-patrak-fonts="1"] .patrak-reg-right-page,
.patrak-root[data-patrak-fonts="1"] .patrak-reg-right-page tbody td,
.patrak-root[data-patrak-fonts="1"] .patrak-day-h,
.patrak-root[data-patrak-fonts="1"] .patrak-day-c,
.patrak-root[data-patrak-fonts="1"] .patrak-day-f{font-size:${resolvedFonts.day}pt !important;}
.patrak-root[data-patrak-fonts="1"] .patrak-unified th.patrak-vhdr > span{font-size:${resolvedFonts.vhdr}pt !important;}
.patrak-root[data-patrak-fonts="1"] .patrak-summary-row .patrak-name-cell{font-size:${resolvedFonts.summary}pt !important;}
`.replace(/\s+/g, " ");
  const monthName = GUJARATI_MONTHS[parseInt(data.month, 10) - 1] || data.month;
  const yearShort = data.year.slice(-2);
  const cls = data.classification;
  const govtRows = PATRAK_TYPE_ROWS.filter((r) => r.isGovtWaiver);
  const rowsPerPage = clampRegisterRowsPerPage(registerRowsPerPage);
  const emptyRows = clampEmptyRows(registerEmptyRows);
  const registerSpreads = useMemo(
    () =>
      buildRegisterSpreads(registerRows, {
        perPage: rowsPerPage,
        emptyRows,
        fillPage: registerFillPage,
      }),
    [registerRows, rowsPerPage, emptyRows, registerFillPage],
  );
  const adm = padAdmission(admissions, 6);
  const t = useT();
  const [dayColumns, setDayColumns] = useState<DayColumn[]>([]);
  const [dayDraft, setDayDraft] = useState<Record<string, string>>({});
  const [daySaving, setDaySaving] = useState(false);
  const [dayNote, setDayNote] = useState("");
  const [monthDayCount, setMonthDayCount] = useState(31);
  const [manualDay, setManualDay] = useState("");
  const [manualName, setManualName] = useState("");

  const applyDayColumns = (columns: DayColumn[]) => {
    setDayColumns(columns);
    const next: Record<string, string> = {};
    for (const column of columns) next[column.date] = column.message;
    setDayDraft(next);
  };

  useEffect(() => {
    let cancelled = false;
    const month = data.month;
    const year = data.year;
    fetch(`/api/attendance/day-notes?month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((json) => {
        if (cancelled || !json?.columns) return;
        applyDayColumns(json.columns as DayColumn[]);
        if (typeof json.daysInMonth === "number") setMonthDayCount(json.daysInMonth);
        setManualDay("");
        setManualName("");
        setDayNote("");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [data.month, data.year]);

  const dayMessages = useMemo(() => {
    const map: Record<number, string> = {};
    for (const column of dayColumns) {
      const text = (dayDraft[column.date] ?? column.message).trim();
      if (text) map[column.day] = text;
    }
    return map;
  }, [dayColumns, dayDraft]);

  const saveDayNotes = async () => {
    setDaySaving(true);
    setDayNote("");
    try {
      const response = await fetch("/api/attendance/day-notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", month: data.month, year: data.year, notes: dayDraft }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof json.error === "string" ? json.error : t("certificates.dayNotesFailed"));
      if (Array.isArray(json.columns)) applyDayColumns(json.columns as DayColumn[]);
      setDayNote(t("certificates.dayNotesSaved"));
    } catch (error) {
      setDayNote(error instanceof Error ? error.message : t("certificates.dayNotesFailed"));
    } finally {
      setDaySaving(false);
    }
  };

  const addManualHoliday = async () => {
    setDaySaving(true);
    setDayNote("");
    try {
      const response = await fetch("/api/attendance/day-notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add",
          month: data.month,
          year: data.year,
          day: Number(manualDay),
          name: manualName,
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof json.error === "string" ? json.error : t("certificates.dayNotesAddFailed"));
      if (Array.isArray(json.columns)) applyDayColumns(json.columns as DayColumn[]);
      setManualDay("");
      setManualName("");
      setDayNote(t("certificates.dayNotesAdded"));
    } catch (error) {
      setDayNote(error instanceof Error ? error.message : t("certificates.dayNotesAddFailed"));
    } finally {
      setDaySaving(false);
    }
  };

  const removeDayColumn = async (column: DayColumn) => {
    setDaySaving(true);
    setDayNote("");
    try {
      const response = await fetch("/api/attendance/day-notes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "remove",
          month: data.month,
          year: data.year,
          date: column.date,
          holidayId: column.holidayId,
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof json.error === "string" ? json.error : t("certificates.dayNotesRemoveFailed"));
      if (Array.isArray(json.columns)) applyDayColumns(json.columns as DayColumn[]);
      setDayNote(t("certificates.dayNotesRemoved"));
    } catch (error) {
      setDayNote(error instanceof Error ? error.message : t("certificates.dayNotesRemoveFailed"));
    } finally {
      setDaySaving(false);
    }
  };

  const kindLabel = (kind: DayColumn["kind"]) => {
    if (kind === "holiday") return t("certificates.dayNotesHoliday");
    if (kind === "manual") return t("certificates.dayNotesManual");
    return t("certificates.dayNotesSunday");
  };

  const computerNoKey = `patrak-computer-no-${data.standard}-${data.section}`;
  const [computerNo, setComputerNo] = useState("");
  useEffect(() => {
    setComputerNo(localStorage.getItem(computerNoKey) ?? "");
  }, [computerNoKey]);
  useEffect(() => {
    if (computerNo) localStorage.setItem(computerNoKey, computerNo);
    else localStorage.removeItem(computerNoKey);
  }, [computerNo, computerNoKey]);

  return (
    <div className="patrak-root" data-patrak-fonts="1" style={fontVars as CSSProperties}>
      <style dangerouslySetInnerHTML={{ __html: liveFontCss }} />
      <div className="patrak-day-notes no-print">
        <div className="patrak-day-notes-head">
          <div>
            <strong>{t("certificates.dayNotesTitle")}</strong>
            <p>{t("certificates.dayNotesHint")}</p>
          </div>
          <button type="button" onClick={() => void saveDayNotes()} disabled={daySaving}>
            {daySaving ? t("common.saving") : t("certificates.dayNotesSave")}
          </button>
        </div>

        <div className="patrak-day-notes-add">
          <strong>{t("certificates.dayNotesAddTitle")}</strong>
          <div className="patrak-day-notes-add-row">
            <label>
              <span>{t("certificates.dayNotesPickDay")}</span>
              <select value={manualDay} onChange={(e) => setManualDay(e.target.value)}>
                <option value="">{t("common.select")}</option>
                {Array.from({ length: monthDayCount }, (_, i) => i + 1).map((day) => (
                  <option key={day} value={String(day)}>
                    {day}
                  </option>
                ))}
              </select>
            </label>
            <label className="patrak-day-notes-add-name">
              <span>{t("certificates.dayNotesHolidayName")}</span>
              <input
                value={manualName}
                maxLength={40}
                placeholder={t("certificates.dayNotesHolidayPlaceholder")}
                onChange={(e) => setManualName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void addManualHoliday();
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => void addManualHoliday()}
              disabled={daySaving || !manualDay || !manualName.trim()}
            >
              {t("certificates.dayNotesAdd")}
            </button>
          </div>
        </div>

        {dayColumns.length > 0 ? (
          <div className="patrak-day-notes-grid">
            {dayColumns.map((column) => (
              <div key={column.date} className="patrak-day-notes-item">
                <label>
                  <span>
                    {column.date.slice(8)}
                    <em>{kindLabel(column.kind)}</em>
                  </span>
                  <input
                    value={dayDraft[column.date] ?? column.message}
                    maxLength={40}
                    placeholder={column.title}
                    onChange={(event) =>
                      setDayDraft((prev) => ({ ...prev, [column.date]: event.target.value }))
                    }
                  />
                </label>
                {column.removable ? (
                  <button
                    type="button"
                    className="patrak-day-notes-remove"
                    onClick={() => void removeDayColumn(column)}
                    disabled={daySaving}
                    title={t("certificates.dayNotesRemove")}
                  >
                    ×
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <p className="patrak-day-notes-empty">{t("certificates.dayNotesEmpty")}</p>
        )}
        {dayNote ? <p className="patrak-day-notes-status">{dayNote}</p> : null}
      </div>

      <p className="patrak-print-hint no-print">
        Print mode:{" "}
        <strong>
          {printMode === "blank"
            ? "Blank (empty attendance)"
            : "With attendance"}
        </strong>
        {" · "}
        Legal 8.5×14 in · Portrait — ડાબું પાનું, પછી જમણું. Scale 100% · Fit to page
        OFF.
      </p>

      {/* ── Sheet 1: summary (legal portrait) ───────────────── */}
      <div className="patrak-screen-label no-print">પાનું 1 — સારાંશ · Legal portrait</div>
      <div className="patrak-sheet patrak-portrait patrak-summary">
        <div className="patrak-head">
          <div className="patrak-head-school">સાર્વજનિક હાઈસ્કુલ – ફોર્ટ-સોનગઢ</div>
          <div className="patrak-head-row">
            <span />
            <span className="patrak-head-div">{patrakDivision(data.standard, schoolCode)}</span>
            <span className="patrak-head-comp">
              કોમ્પ્યુટર નંબર :-{" "}
              <input
                className="patrak-head-comp-inp"
                value={computerNo}
                onChange={(e) => setComputerNo(e.target.value)}
                aria-label="કોમ્પ્યુટર નંબર"
              />
            </span>
          </div>
          <h1 className="patrak-title">માસિક હાજરી પત્રક</h1>
          <div className="patrak-head-meta">
            <span>માહે <u className="patrak-ul-line patrak-ul-lg">{monthName}</u></span>
            <span><u className="patrak-ul-line patrak-ul-sm">{g(data.year)}</u></span>
            <span>ધોરણ <u className="patrak-ul-line patrak-ul-sm">{g(data.standard)}</u></span>
            <span>વર્ગ <u className="patrak-ul-line patrak-ul-sm">{data.section}</u></span>
            <span className="patrak-head-teacher">
              વર્ગ શિક્ષક <u className="patrak-ul-line patrak-ul-xl">{data.classTeacher || "\u00a0"}</u>
            </span>
          </div>
          <div className="patrak-head-sub">વિદ્યાર્થીઓની હકીકત</div>
        </div>

        <table className="patrak-tbl patrak-move">
          <thead>
            <tr>
              <th colSpan={2} rowSpan={3} className="patrak-type-hdr">વિદ્યાર્થીના પ્રકાર</th>
              <th colSpan={2}>માસના પ્રથમ દિવસે સંખ્યા</th>
              <th colSpan={3}>આ માસમાં દાખલ થયા</th>
              <th colSpan={4}>આ માસમાં વર્ગમાંથી ગયા</th>
              <th colSpan={2}>માસના છેલ્લા દિવસે બાકી રહેતી સંખ્યા</th>
              <th rowSpan={3} className="patrak-w-note">નોંધ</th>
            </tr>
            <tr>
              <th rowSpan={2}>કુમાર</th>
              <th rowSpan={2}>કન્યા</th>
              <th rowSpan={2}>નવા</th>
              <th colSpan={2}>બીજા વર્ગમાંથી</th>
              <th colSpan={2}>શાળા છોડીને</th>
              <th colSpan={2}>બીજા વર્ગમાં</th>
              <th rowSpan={2}>કુમાર</th>
              <th rowSpan={2}>કન્યા</th>
            </tr>
            <tr>
              <th className="patrak-vhdr"><span>ત્યાં ફી આપીને</span></th>
              <th className="patrak-vhdr"><span>ત્યાં ફી આપ્યા વિના</span></th>
              <th className="patrak-vhdr"><span>ફી આપીને</span></th>
              <th className="patrak-vhdr"><span>ફી આપ્યા વિના</span></th>
              <th className="patrak-vhdr"><span>ફી આપીને</span></th>
              <th className="patrak-vhdr"><span>ફી આપ્યા વિના</span></th>
            </tr>
          </thead>
          <tbody>
            {typeRows.map((def) => {
              const row = data.movement[def.key] || {
                opening: { boys: 0, girls: 0 },
                admittedNew: 0,
                transferPaid: 0,
                transferUnpaid: 0,
                schoolPaid: 0,
                schoolUnpaid: 0,
                classPaid: 0,
                classUnpaid: 0,
                closing: { boys: 0, girls: 0 },
                note: "",
              };
              // 405 Std 11–12: no school/govt waiver side column — flat labels with ST/SC/EWS/BAXI/General
              if (hs1112Form) {
                return (
                  <tr
                    key={def.key}
                    className={def.key === "total" ? "patrak-total-row" : undefined}
                  >
                    <td colSpan={2}>{def.label}</td>
                    <MovementCells row={row} />
                    <td>{row.note}</td>
                  </tr>
                );
              }
              const isGovt =
                "isGovtWaiver" in def && Boolean((def as { isGovtWaiver?: boolean }).isGovtWaiver);
              if (def.key === "fullFee") {
                return (
                  <tr key={def.key}>
                    <td colSpan={2}>{def.label}</td>
                    <MovementCells row={row} />
                    <td>{row.note}</td>
                  </tr>
                );
              }
              if (isGovt && def.key === govtRows[0]?.key) {
                return (
                  <tr key={def.key}>
                    <td rowSpan={PATRAK_GOVT_WAIVER_COUNT} className="patrak-vhdr patrak-waiver-side">
                      <span>સરકાર તરફથી માફી</span>
                    </td>
                    <td>{def.label}</td>
                    <MovementCells row={row} />
                    <td>{row.note}</td>
                  </tr>
                );
              }
              if (isGovt) {
                return (
                  <tr key={def.key}>
                    <td>{def.label}</td>
                    <MovementCells row={row} />
                    <td>{row.note}</td>
                  </tr>
                );
              }
              return (
                <tr key={def.key} className={def.key === "total" ? "patrak-total-row" : undefined}>
                  <td colSpan={2}>{def.label}</td>
                  <MovementCells row={row} />
                  <td>{row.note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="patrak-keep-footer">
          <div className="patrak-cls-title">માસના છેલ્લા દિવસે રહેલ વિદ્યાર્થીઓની સંખ્યાનું વર્ગીકરણ</div>
          <table className="patrak-tbl patrak-cls">
            <thead>
              <tr>
                <th rowSpan={2}>ઉજળિયાત</th>
                <th rowSpan={2}>મધ્યમ</th>
                <th rowSpan={2}>પછાત</th>
                <th rowSpan={2}>કુલ</th>
                <th colSpan={6}>બીજા</th>
                <th rowSpan={2}>એકંદરે કુલ</th>
                <th rowSpan={2} className="patrak-vhdr patrak-w-avg"><span>આ માસની સરાસરી હાજરી</span></th>
              </tr>
              <tr>
                <th>જૈન</th>
                <th>પારસી</th>
                <th>મુસલમાન</th>
                <th>શીખ</th>
                <th>ખ્રિસ્તી</th>
                <th>કુલ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                {[
                  cls.ujaniyat,
                  cls.madhyam,
                  cls.pachhat,
                  cls.groupTotal,
                  cls.other.jain,
                  cls.other.parsi,
                  cls.other.muslim,
                  cls.other.sikh,
                  cls.other.christian,
                  cls.other.total,
                  cls.grandTotal,
                  cls.avgAttendance,
                ].map((v, i) => (
                  <td key={i} className="patrak-c">
                    {v ? g(v) : "\u00a0"}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>

          <div className="patrak-sigs">
            <span>વર્ગ શિક્ષક</span>
            <span>હિસાબનીશ</span>
            <span>આચાર્ય / આચાર્યા</span>
          </div>
        </div>
      </div>

      {/* Register spreads: N students/page (manageable). Last spread = summary rows. */}
      {registerSpreads.map((spread) => (
        <RegisterSpread
          key={`reg-${spread.start}-${spread.count}`}
          rows={padRegister(registerRows, spread.start, spread.count)}
          variant={spread.isLast ? "sheet3" : "sheet2"}
          leftPageNo={spread.leftPageNo}
          rightPageNo={spread.rightPageNo}
          monthName={monthName}
          standard={data.standard}
          section={data.section}
          yearShort={yearShort}
          month={data.month}
          year={data.year}
          summaryStudents={spread.isLast ? registerRows : undefined}
          admissions={spread.isLast ? admissions : undefined}
          leavers={spread.isLast ? leavers : undefined}
          dayMessages={dayMessages}
          capacityRows={rowsPerPage}
        />
      ))}

      {/* ── Last page: reports (legal portrait) ───────────────── */}
      <div className="patrak-screen-label no-print">છેલ્લું પાનું — અહેવાલ · Legal portrait</div>
      <div className="patrak-sheet patrak-portrait patrak-sheet-last patrak-reports">

        <h3 className="patrak-sec-title">નવા દાખલ થયેલ વિદ્યાર્થીઓનો અહેવાલ</h3>
        <table className="patrak-tbl patrak-adm">
          <thead>
            <tr>
              <th className="patrak-w-ser2">અનુક્રમ નંબર</th>
              <th className="patrak-w-gr2">જ.ર. નંબર</th>
              <th>વિદ્યાર્થીનું નામ</th>
              <th className="patrak-w-date2">દાખલ તારીખ</th>
              <th className="patrak-w-note2">નોંધ</th>
            </tr>
          </thead>
          <tbody>
            {adm.map((r) => (
              <tr key={r.serial}>
                <td className="patrak-c">{g(r.serial)}</td>
                <td>{r.grNumber}</td>
                <td className="font-gujarati">{r.name}</td>
                <td>{r.admissionDate}</td>
                <td>{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <LeaversReportTable
          key={`lev-${leavers.map((r) => r.grNumber).join("|") || "empty"}-${leavers.length}`}
          initialRows={leavers}
        />

        <p className="patrak-decl">ઉપરના ખાનાઓમાં ભરેલી હકીકત જનરલ રજીસ્ટર પ્રમાણે ખરી છે.</p>
        <div className="patrak-sigs patrak-sigs-rpt">
          <span>વર્ગ શિક્ષક<br /><small className="patrak-sig-date">તા.{"\u00a0".repeat(8)}- 20</small></span>
          <span>તપાસનીશ<br /><small className="patrak-sig-date">તા.{"\u00a0".repeat(8)}- 20</small></span>
          <span>આચાર્ય / આચાર્યા<br /><small className="patrak-sig-date">તા.{"\u00a0".repeat(8)}- 20</small></span>
        </div>

        <div className="patrak-suchna">
          <div className="patrak-suchna-head">
            <span className="patrak-suchna-lines" aria-hidden="true" />
            <span className="patrak-suchna-title">સૂચના</span>
            <span className="patrak-suchna-lines" aria-hidden="true" />
          </div>
          <ul className="patrak-suchna-list">
            {PATRAK_SUCHNA.map((text, i) => (
              <li key={i}>
                <span className="patrak-suchna-icon" aria-hidden="true">☞</span>
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <style jsx global>{`
        .patrak-root {
          font-family: ${FONT};
          color: ${INK};
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
          display: block;
          width: 100%;
          overflow-x: auto;
          padding: 8px 4px 32px;
        }
        .patrak-root .patrak-print-hint {
          text-align: center;
          font-size: 13px;
          color: #334155;
          background: #f8fafc;
          border: 1px dashed #94a3b8;
          border-radius: 10px;
          padding: 8px 12px;
          margin: 0 auto 14px;
          max-width: 100%;
        }
        .patrak-root .patrak-sheet {
          box-sizing: border-box;
          background: #fff;
          page: patrak-legal;
          page-break-after: always;
          break-after: page;
          page-break-inside: avoid;
          break-inside: avoid;
          margin: 0 auto 28px;
          box-shadow: 0 6px 24px rgba(0,0,0,.12);
          overflow: hidden;
          border: 1px solid #d8e2e8;
          width: ${LEGAL.w};
          max-width: ${LEGAL.w};
          height: ${LEGAL.h};
          min-height: ${LEGAL.h};
          max-height: ${LEGAL.h};
          padding: ${LEGAL.padY} ${LEGAL.padX};
          display: flex;
          flex-direction: column;
        }
        .patrak-root .patrak-portrait,
        .patrak-root .patrak-landscape {
          width: ${LEGAL.w};
          max-width: ${LEGAL.w};
          height: ${LEGAL.h};
          min-height: ${LEGAL.h};
          max-height: ${LEGAL.h};
        }
        .patrak-root .patrak-sheet-last {
          page-break-after: auto;
          break-after: auto;
        }
        .patrak-root .patrak-screen-label {
          display: none;
        }
        .patrak-root .patrak-title {
          text-align: center;
          font-size: var(--patrak-fs-title, 14pt);
          font-weight: 700;
          margin: 0 0 2.5mm;
          letter-spacing: 0.03em;
          flex: 0 0 auto;
        }
        .patrak-root .patrak-meta {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          gap: 1.5mm 6mm;
          font-size: 10pt;
          margin-bottom: 2.5mm;
          flex: 0 0 auto;
        }
        .patrak-root .patrak-fill { min-width: 22mm; display: inline-block; }

        .patrak-root .patrak-head {
          border: 1.5px solid ${INK};
          border-bottom: none;
          padding: 2.5mm 3mm 1.5mm;
          text-align: center;
          flex: 0 0 auto;
        }
        .patrak-root .patrak-head + .patrak-move { margin-top: 0; }
        .patrak-root .patrak-head-school {
          font-size: var(--patrak-fs-school, 19pt);
          font-weight: 800;
          letter-spacing: 0.02em;
          line-height: 1.2;
        }
        .patrak-root .patrak-head-row {
          display: grid;
          grid-template-columns: 1fr auto 1fr;
          align-items: center;
          margin-top: 0.5mm;
        }
        .patrak-root .patrak-head-div { font-size: 11pt; font-weight: 600; }
        .patrak-root .patrak-head-comp {
          justify-self: end;
          font-size: 10pt;
          font-weight: 700;
          white-space: nowrap;
        }
        .patrak-root .patrak-head-comp-inp {
          width: 18mm;
          border: none;
          border-bottom: 1px solid ${INK};
          background: transparent;
          color: ${INK};
          font: inherit;
          text-align: center;
          outline: none;
          padding: 0;
        }
        .patrak-root .patrak-head .patrak-title {
          font-size: var(--patrak-fs-title, 16pt);
          font-weight: 800;
          margin: 0.5mm 0 2mm;
        }
        .patrak-root .patrak-head-meta {
          display: flex;
          align-items: baseline;
          gap: 3mm;
          font-size: 10.5pt;
          text-align: left;
          white-space: nowrap;
        }
        .patrak-root .patrak-head-teacher { flex: 1; display: flex; gap: 1.5mm; }
        .patrak-root .patrak-ul-line {
          display: inline-block;
          text-decoration: none;
          border-bottom: 1px solid ${INK};
          text-align: center;
          font-weight: 600;
          padding: 0 1mm;
        }
        .patrak-root .patrak-ul-sm { min-width: 16mm; }
        .patrak-root .patrak-ul-lg { min-width: 32mm; }
        .patrak-root .patrak-ul-xl { flex: 1; min-width: 40mm; }
        .patrak-root .patrak-head-sub {
          font-size: 14pt;
          font-weight: 800;
          margin-top: 2mm;
        }
        .patrak-root .patrak-ul {
          display: inline-block;
          min-width: 12mm;
          border-bottom: 1px solid ${INK};
          padding: 0 1mm;
        }
        .patrak-root .patrak-ul-wide {
          display: inline-block;
          min-width: 35mm;
          border-bottom: 1px solid ${INK};
          margin: 0 2mm;
        }
        .patrak-root .patrak-tbl {
          width: 100%;
          border-collapse: collapse;
          font-size: 8pt;
          table-layout: fixed;
        }
        .patrak-root .patrak-tbl th,
        .patrak-root .patrak-tbl td {
          border: 1px solid ${INK};
          padding: 2px 3px;
          vertical-align: middle;
          line-height: 1.25;
          color: ${INK};
          background: #fff;
        }
        .patrak-root .patrak-tbl th {
          font-weight: 600;
          text-align: center;
        }
        .patrak-root .patrak-c { text-align: center; }
        .patrak-root .patrak-move {
          font-size: 9.5pt;
          margin-bottom: 3mm;
          width: 100%;
          max-width: 100%;
          table-layout: fixed;
          box-sizing: border-box;
          flex: 0 0 auto;
        }
        .patrak-root .patrak-move thead th {
          overflow: hidden;
        }
        .patrak-root .patrak-type-hdr {
          width: 15%;
          overflow: hidden;
        }
        .patrak-root .patrak-move td,
        .patrak-root .patrak-move th {
          padding: 1px 1px;
          height: auto;
          min-height: 5.5mm;
          word-break: break-word;
          overflow: hidden;
        }
        .patrak-root .patrak-summary {
          overflow: hidden;
          justify-content: flex-start;
        }
        .patrak-root .patrak-summary .patrak-move thead tr:nth-child(1),
        .patrak-root .patrak-summary .patrak-move thead tr:nth-child(2) {
          height: 9mm;
        }
        .patrak-root .patrak-summary .patrak-move thead .patrak-vhdr {
          height: 30mm;
          max-height: 30mm;
        }
        .patrak-root .patrak-summary .patrak-move thead .patrak-vhdr span {
          max-height: 29mm;
          font-size: 8.5pt;
        }
        .patrak-root .patrak-summary .patrak-move tbody td {
          height: 10mm;
          min-height: 10mm;
          max-height: 10.5mm;
          padding: 0 2px;
          font-size: 10pt;
        }
        .patrak-root .patrak-type-hdr { width: 16%; }
        .patrak-root .patrak-waiver-side { width: 8mm; padding: 0 !important; overflow: hidden; }
        .patrak-root .patrak-waiver-side span {
          writing-mode: vertical-rl;
          transform: rotate(180deg);
          display: inline-block;
          font-size: 9.5pt;
          font-weight: 600;
          letter-spacing: 0.04em;
          max-height: 100%;
        }
        .patrak-root .patrak-vhdr { padding: 0 1px; overflow: hidden; }
        .patrak-root .patrak-vhdr span {
          writing-mode: vertical-rl;
          transform: rotate(180deg);
          display: inline-block;
          font-size: 8.5pt;
          line-height: 1.1;
          white-space: nowrap;
        }
        .patrak-root .patrak-total-row td { font-weight: 700; }
        .patrak-root .patrak-cls-title {
          text-align: center;
          font-size: 11pt;
          font-weight: 600;
          margin: 2mm 0 1.5mm;
          page-break-before: avoid;
          break-before: avoid;
        }
        .patrak-root .patrak-keep-footer {
          flex: 0 0 auto;
          margin-top: 3mm;
          page-break-before: avoid;
          break-before: avoid;
          page-break-inside: avoid;
          break-inside: avoid;
        }
        .patrak-root .patrak-cls { font-size: 10pt; margin-bottom: 2mm; }
        .patrak-root .patrak-cls td { height: 10mm; }
        .patrak-root .patrak-w-avg { width: 14mm; }
        .patrak-root .patrak-sigs {
          display: flex;
          justify-content: space-between;
          font-size: 10pt;
          margin-top: 6mm;
          padding-top: 8mm;
          page-break-before: avoid;
          break-before: avoid;
          page-break-inside: avoid;
          break-inside: avoid;
        }
        .patrak-root .patrak-sigs span { flex: 1; text-align: center; }
        .patrak-root .patrak-sigs-rpt { margin-top: 6mm; padding-top: 6mm; }
        .patrak-root .patrak-sigs-rpt small { font-size: 7pt; }
        .patrak-root .patrak-sig-date { letter-spacing: 0.05em; }

        .patrak-root .patrak-suchna {
          margin-top: 8mm;
          font-size: 9.5pt;
          line-height: 1.55;
          page-break-inside: avoid;
          break-inside: avoid;
        }
        .patrak-root .patrak-suchna-head {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 3mm;
          margin-bottom: 3mm;
        }
        .patrak-root .patrak-suchna-lines {
          display: inline-block;
          width: 12mm;
          height: 2.4mm;
          border-top: 1.5px solid ${INK};
          border-bottom: 1.5px solid ${INK};
          position: relative;
        }
        .patrak-root .patrak-suchna-lines::after {
          content: "";
          position: absolute;
          left: 0;
          right: 0;
          top: 50%;
          border-top: 1.5px solid ${INK};
          transform: translateY(-50%);
        }
        .patrak-root .patrak-suchna-title {
          font-size: 13pt;
          font-weight: 700;
          padding: 0.5mm 5mm;
          border: 1.5px solid ${INK};
          border-radius: 999px;
        }
        .patrak-root .patrak-suchna-list {
          list-style: none;
          margin: 0;
          padding: 0 2mm;
        }
        .patrak-root .patrak-suchna-list li {
          display: flex;
          align-items: flex-start;
          gap: 2.5mm;
          margin-bottom: 2mm;
          text-align: justify;
        }
        .patrak-root .patrak-suchna-icon {
          flex: 0 0 auto;
          font-size: 14pt;
          line-height: 1.1;
          font-family: "Segoe UI Symbol", "DejaVu Sans", "Noto Sans Symbols", sans-serif;
        }

        .patrak-root .patrak-reg-page {
          /* Defaults; each RegisterSpread overrides via inline style for N-row fit. */
          --patrak-meta-h: 7mm;
          --patrak-colhdr-h: 36mm;
          --patrak-hdr-h: calc(var(--patrak-meta-h) + var(--patrak-colhdr-h));
          --patrak-row-h: 5.8mm;
          --patrak-foot-h: 5mm;
          width: 100%;
        }
        /* Left / right each fill one Legal portrait sheet */
        .patrak-root .patrak-reg-left-sheet,
        .patrak-root .patrak-reg-right-sheet {
          display: flex;
          flex-direction: column;
          width: ${LEGAL.w};
          max-width: ${LEGAL.w};
          height: ${LEGAL.h};
          min-height: ${LEGAL.h};
          max-height: ${LEGAL.h};
          box-sizing: border-box;
        }
        .patrak-root .patrak-join-fold {
          display: none;
        }
        .patrak-root .patrak-spread-markers {
          display: flex;
          flex-direction: row;
          height: 5mm;
          min-height: 5mm;
          margin-bottom: 1.5mm;
          flex-shrink: 0;
        }
        .patrak-root .patrak-spread-markers-single {
          justify-content: center;
        }
        .patrak-root .patrak-spread-marker-slot {
          flex: 1 1 50%;
          text-align: center;
        }
        .patrak-root .patrak-spread-marker-slot .patrak-pg-marker {
          margin: 0 auto;
        }
        .patrak-root .patrak-unified {
          width: 100%;
          /* Do not flex-grow — few rows must keep fixed mm height (no stretch). */
          flex: 0 0 auto;
          height: auto;
          border: 2.5px double ${INK};
          table-layout: fixed;
          border-collapse: collapse;
        }
        .patrak-root .patrak-unified tbody tr {
          height: var(--patrak-row-h);
          max-height: var(--patrak-row-h);
        }
        .patrak-root .patrak-fold {
          display: none;
        }
        .patrak-root .patrak-unified thead th[rowspan="2"] {
          height: var(--patrak-hdr-h);
          vertical-align: bottom;
        }
        .patrak-root .patrak-unified .patrak-reg-h1 { height: var(--patrak-meta-h); }
        .patrak-root .patrak-unified .patrak-reg-h2 { height: var(--patrak-colhdr-h); }
        .patrak-root .patrak-unified .patrak-fee-group {
          height: var(--patrak-meta-h) !important;
          font-size: 12pt;
          font-weight: 700;
          vertical-align: middle !important;
        }
        .patrak-root .patrak-unified .patrak-reg-hdr-cell {
          height: var(--patrak-meta-h) !important;
          font-size: 10.5pt;
          vertical-align: middle !important;
          white-space: nowrap;
          padding: 0.5mm 1mm !important;
          overflow: hidden;
        }
        .patrak-root .patrak-unified tbody td:not(.patrak-day-banner),
        .patrak-root .patrak-unified tfoot td {
          height: var(--patrak-row-h) !important;
          min-height: var(--patrak-row-h) !important;
          max-height: var(--patrak-row-h) !important;
          padding: 0 1px !important;
          font-size: 9pt;
          line-height: 1;
          overflow: hidden;
          white-space: nowrap;
          box-sizing: border-box;
        }
        .patrak-root .patrak-unified tfoot td {
          height: var(--patrak-foot-h) !important;
          min-height: var(--patrak-foot-h) !important;
          max-height: var(--patrak-foot-h) !important;
        }
        .patrak-root .patrak-unified .patrak-day-h,
        .patrak-root .patrak-unified .patrak-day-c,
        .patrak-root .patrak-unified .patrak-day-f {
          width: 4.4mm !important;
          max-width: 4.4mm !important;
          min-width: 4.2mm !important;
          padding: 0 !important;
          text-align: center;
          font-size: 7.5pt;
        }
        .patrak-root .patrak-reg-right-only col.patrak-col-day { width: 4.4mm; }
        .patrak-root .patrak-reg-right-only col.patrak-col-ser { width: 7mm; }
        .patrak-root .patrak-reg-right-only col.patrak-col-sum { width: 13.5mm; }
        .patrak-root .patrak-reg-right-only col.patrak-col-note { width: 15mm; }
        .patrak-root .patrak-unified th.patrak-day-h { font-weight: 700; }
        /* Left register page: fixed mm columns (same for sheet 2 and 3, and class-register); name takes the rest */
        .patrak-root .patrak-reg-left-only col.patrak-lc-gr { width: 12mm; }
        .patrak-root .patrak-reg-left-only col.patrak-lc-caste { width: 33mm; }
        .patrak-root .patrak-reg-left-only col.patrak-lc-dob { width: 21mm; }
        .patrak-root .patrak-reg-left-only col.patrak-lc-fee { width: 10mm; }
        .patrak-root .patrak-reg-left-only col.patrak-lc-date { width: 10mm; }
        .patrak-root .patrak-reg-left-only col.patrak-lc-cat { width: 14mm; }
        .patrak-root .patrak-reg-left-only col.patrak-lc-sign { width: 12mm; }
        .patrak-root .patrak-reg-left-only col.patrak-lc-ser { width: 10mm; }
        .patrak-root .patrak-reg-left-only col.patrak-lc-name { width: auto; }
        .patrak-root .patrak-reg-left-only th.patrak-w-name { width: auto !important; min-width: 0 !important; }
        /* Gujarati matras sit above/below the line box: keep generous line-height and never clip the text box itself */
        .patrak-root .patrak-unified td.patrak-caste-cell {
          white-space: nowrap;
          font-size: var(--patrak-fs-caste, 8pt);
          line-height: 1.4;
          text-align: center;
          vertical-align: middle;
          padding: 0 0.5mm !important;
        }
        .patrak-root .patrak-caste-txt {
          display: block;
          overflow: visible;
        }
        .patrak-root .patrak-unified td.patrak-cat-cell { font-size: var(--patrak-fs-caste, 8pt); font-weight: 600; }
        .patrak-root .patrak-unified td.patrak-dob-cell { font-size: var(--patrak-fs-dob, 9pt); }
        .patrak-root .patrak-unified td.patrak-ser-cell { font-size: var(--patrak-fs-ser, 9pt); font-weight: 700; }
        .patrak-root .patrak-reg-left-only .patrak-w-ser { width: 10mm !important; min-width: 10mm; }
        .patrak-root .patrak-reg-left-only .patrak-w-name { width: auto; min-width: 58mm; }
        .patrak-root .patrak-reg-left-only .patrak-fee-sub { width: 10mm; }
        .patrak-root .patrak-reg-left-only .patrak-w-date { width: 10mm; }
        .patrak-root .patrak-reg-left-only .patrak-w-sign { width: 10mm; }
        .patrak-root .patrak-unified .patrak-w-gr { width: 12mm; }
        .patrak-root .patrak-unified .patrak-w-dob { width: 16mm; }
        .patrak-root .patrak-unified .patrak-w-caste { width: 20mm; }
        .patrak-root .patrak-unified .patrak-w-cat { width: 12mm; }
        .patrak-root .patrak-unified .patrak-w-ser { width: 7mm !important; min-width: 7mm; }
        .patrak-root .patrak-unified .patrak-w-name { width: 54mm; min-width: 44mm; }
        .patrak-root .patrak-unified .patrak-w-sum {
          width: 13.5mm !important;
          min-width: 12.5mm !important;
          max-width: 14.5mm !important;
        }
        .patrak-root .patrak-unified .patrak-w-note {
          width: 15mm !important;
          min-width: 14mm !important;
          max-width: 16mm !important;
        }
        .patrak-root .patrak-unified .patrak-w-date { width: 6mm; }
        .patrak-root .patrak-unified .patrak-w-sign { width: 6mm; }
        .patrak-root .patrak-unified .patrak-fee-sub { width: 8mm; }
        /* Vertical headers: do not clip long Gujarati labels */
        .patrak-root .patrak-unified th.patrak-vhdr {
          overflow: visible !important;
          vertical-align: bottom !important;
          padding: 1px 1px !important;
        }
        .patrak-root .patrak-unified th.patrak-vhdr > span {
          writing-mode: vertical-rl;
          transform: rotate(180deg);
          display: inline-block;
          max-height: none !important;
          font-size: var(--patrak-fs-vhdr, 10pt) !important;
          font-weight: 600;
          line-height: 1.2 !important;
          letter-spacing: 0.015em;
          white-space: nowrap;
          overflow: visible !important;
          text-overflow: clip;
          padding: 0 0 2px;
        }
        .patrak-root .patrak-day-edit {
          display: flex;
          flex-wrap: wrap;
          gap: 8px 16px;
          justify-content: center;
          margin: 0 0 6px;
          font-size: 12px;
          color: #64748b;
        }
        .patrak-root .patrak-day-edit label {
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        .patrak-root .patrak-unified th.patrak-w-sum > span {
          font-size: 8pt !important;
          line-height: 1.2 !important;
          max-height: calc(var(--patrak-colhdr-h) - 2mm) !important;
          white-space: normal;
        }
        .patrak-root .patrak-unified th.patrak-w-sum .patrak-hdr-dots-inp {
          writing-mode: horizontal-tb !important;
          transform: none !important;
          display: inline-block;
          width: 2.6em;
          min-width: 2em;
          max-width: 3em;
          font-size: 7.5pt;
          margin: 0 0.4mm;
          vertical-align: baseline;
        }
        .patrak-root .patrak-unified th.patrak-w-note > span {
          font-size: 10.5pt !important;
          font-weight: 700;
        }
        .patrak-root .patrak-unified th.patrak-w-sum {
          overflow: hidden !important;
        }
        .patrak-root .patrak-unified .patrak-vstack {
          writing-mode: vertical-rl;
          transform: rotate(180deg);
          display: inline-block;
          white-space: normal;
          text-align: center;
          font-size: 7.5pt !important;
          line-height: 1.2 !important;
          letter-spacing: 0.01em;
          overflow: hidden;
          font-weight: 600;
        }
        .patrak-root .patrak-unified .patrak-name-hdr {
          font-size: var(--patrak-fs-nameHdr, 14pt) !important;
          line-height: 1.2 !important;
          padding: 2px 3px !important;
          white-space: normal !important;
          writing-mode: horizontal-tb !important;
          transform: none !important;
          overflow: visible !important;
          text-align: center;
          vertical-align: middle !important;
          font-weight: 700;
        }
        .patrak-root .patrak-unified .patrak-name-cell {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          font-size: var(--patrak-fs-name, 12.5pt);
          font-weight: 600;
          line-height: 1.1;
          letter-spacing: 0.01em;
          text-align: left;
          padding: 0 2.5px !important;
        }
        .patrak-root .patrak-pg-marker {
          font-size: 10pt;
          font-weight: 600;
          z-index: 3;
          background: #fff;
          padding: 0 3mm;
          white-space: nowrap;
          line-height: 1.2;
          color: ${INK};
        }
        .patrak-root .patrak-pg-marker-center {
          position: relative;
          text-align: center;
          margin: 0 auto 2mm;
          width: fit-content;
        }
        .patrak-root .patrak-reg-left-page,
        .patrak-root .patrak-reg-right-page {
          width: 100%;
          flex: 1 1 auto;
          border: 2.5px double ${INK};
          table-layout: fixed;
          border-spacing: 0;
        }
        .patrak-root .patrak-reg-left-page { font-size: var(--patrak-fs-body, 8pt); }
        .patrak-root .patrak-reg-right-page { font-size: var(--patrak-fs-day, 7.5pt); }
        .patrak-root .patrak-reg-h1 { height: var(--patrak-meta-h); }
        .patrak-root .patrak-reg-h2 { height: var(--patrak-colhdr-h); }
        .patrak-root .patrak-reg-left-page thead th[rowspan="2"],
        .patrak-root .patrak-reg-right-page thead th[rowspan="2"] {
          height: var(--patrak-hdr-h);
          vertical-align: bottom;
          padding: 2px 2px;
        }
        .patrak-root .patrak-fee-group {
          height: var(--patrak-meta-h) !important;
          padding: 1px 3px !important;
          font-size: 10pt;
          font-weight: 700;
          vertical-align: middle !important;
          white-space: nowrap;
        }
        .patrak-root .patrak-fee-sub {
          height: var(--patrak-colhdr-h) !important;
          vertical-align: bottom;
        }
        .patrak-root .patrak-name-hdr {
          writing-mode: horizontal-tb !important;
          transform: none !important;
          font-size: var(--patrak-fs-nameHdr, 14pt) !important;
          font-weight: 600;
          line-height: 1.25;
          white-space: normal;
          text-align: center;
          vertical-align: middle;
          padding: 3px 5px;
        }
        .patrak-root .patrak-reg-hdr-cell {
          height: var(--patrak-meta-h) !important;
          vertical-align: middle !important;
          text-align: center;
          font-size: 10pt;
          font-weight: 600;
          padding: 1.5mm 2mm !important;
          border-bottom: 1px solid ${INK} !important;
          white-space: nowrap;
        }
        .patrak-root .patrak-reg-hdr-cell .patrak-ul {
          display: inline-block;
          min-width: 10mm;
          border-bottom: 1px solid ${INK};
          padding: 0 1mm;
          font-weight: 700;
        }
        .patrak-root .patrak-reg-hdr-cell .patrak-ul-md { min-width: 18mm; }
        .patrak-root .patrak-hdr-dots-inp {
          display: inline-block;
          width: 3.5em;
          min-width: 3em;
          max-width: 4.5em;
          border: none;
          border-bottom: 1px dotted ${INK};
          background: transparent;
          color: ${INK};
          font: inherit;
          font-size: 9.5pt;
          font-weight: 700;
          text-align: center;
          padding: 0;
          margin: 0 0.3mm;
          line-height: 1;
          outline: none;
          appearance: textfield;
        }
        .patrak-root .patrak-hdr-dots-inp.has-val { border-bottom-style: solid; }
        .patrak-root .patrak-hdr-dots-inp::placeholder {
          color: ${INK};
          opacity: 0.85;
          letter-spacing: 0.5px;
        }
        .patrak-root .patrak-reg-h2 th {
          height: var(--patrak-colhdr-h);
          vertical-align: bottom;
          padding-bottom: 1px;
        }
        .patrak-root .patrak-day-h {
          vertical-align: middle;
          height: var(--patrak-colhdr-h);
          font-size: 7.5pt;
          font-weight: 700;
        }
        .patrak-root .patrak-ser-cell { font-weight: 700; font-size: var(--patrak-fs-ser, 8pt); }
        .patrak-root .patrak-day-h,
        .patrak-root .patrak-day-c,
        .patrak-root .patrak-day-f {
          width: 6.2mm;
          max-width: 6.2mm;
          padding: 0 !important;
          text-align: center;
          font-size: var(--patrak-fs-day, 7pt);
        }
        .patrak-root .patrak-reg-left-page tbody td,
        .patrak-root .patrak-reg-left-page tfoot td,
        .patrak-root .patrak-reg-right-page tbody td,
        .patrak-root .patrak-reg-right-page tfoot td {
          height: var(--patrak-row-h);
          min-height: var(--patrak-row-h);
          box-sizing: border-box;
          padding: 0 2px;
          white-space: nowrap;
          overflow: hidden;
        }
        .patrak-root .patrak-reg-left-page tbody td.patrak-name-cell {
          font-size: var(--patrak-fs-name, 12.5pt) !important;
          font-weight: 600;
          line-height: 1.1;
          letter-spacing: 0.01em;
          white-space: nowrap !important;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .patrak-root .patrak-reg-left-page tbody td { font-size: var(--patrak-fs-body, 8pt); }
        .patrak-root .patrak-reg-right-page tbody td { font-size: var(--patrak-fs-day, 7.5pt); }
        .patrak-root .patrak-day-c {
          height: var(--patrak-row-h) !important;
        }
        .patrak-root .patrak-unified tbody td.patrak-day-banner {
          height: auto !important;
          min-height: 0 !important;
          max-height: none !important;
          vertical-align: middle;
          text-align: center;
          background: #f4fafc;
          white-space: normal !important;
          overflow: hidden;
          padding: 1.5mm 0 !important;
        }
        .patrak-root .patrak-day-banner-text {
          writing-mode: vertical-rl;
          transform: rotate(180deg);
          display: inline-block;
          max-width: 5.8mm;
          font-size: 7pt;
          font-weight: 700;
          line-height: 1.05;
          letter-spacing: 0.08em;
          white-space: nowrap;
        }
        .patrak-root th.patrak-day-off {
          background: #e7f4f8;
        }
        .patrak-root .patrak-day-notes {
          max-width: 920px;
          margin: 0 auto 12px;
          padding: 12px 14px;
          border: 1px solid #bfdbfe;
          border-radius: 12px;
          background: #f8fbff;
          color: #1e3a8a;
        }
        .patrak-root .patrak-day-notes-head {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          align-items: flex-start;
          margin-bottom: 10px;
        }
        .patrak-root .patrak-day-notes-head p {
          margin: 2px 0 0;
          font-size: 12px;
          color: #334155;
        }
        .patrak-root .patrak-day-notes-head button {
          border: 0;
          border-radius: 8px;
          background: #1d4ed8;
          color: #fff;
          font-weight: 600;
          font-size: 13px;
          padding: 8px 14px;
          cursor: pointer;
        }
        .patrak-root .patrak-day-notes-add {
          margin: 0 0 10px;
          padding: 10px;
          border: 1px dashed #93c5fd;
          border-radius: 10px;
          background: #fff;
        }
        .patrak-root .patrak-day-notes-add > strong {
          display: block;
          font-size: 13px;
          color: #0f172a;
          margin-bottom: 8px;
        }
        .patrak-root .patrak-day-notes-add-row {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: end;
        }
        .patrak-root .patrak-day-notes-add-row label {
          display: flex;
          flex-direction: column;
          gap: 4px;
          font-size: 12px;
          font-weight: 600;
          color: #334155;
        }
        .patrak-root .patrak-day-notes-add-name { flex: 1 1 180px; }
        .patrak-root .patrak-day-notes-add-row select,
        .patrak-root .patrak-day-notes-add-row input {
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          padding: 6px 8px;
          font-size: 13px;
          color: #0f172a;
          background: #fff;
          min-height: 36px;
        }
        .patrak-root .patrak-day-notes-add-row button {
          border: none;
          border-radius: 8px;
          background: #0369a1;
          color: #fff;
          font-weight: 600;
          padding: 8px 14px;
          cursor: pointer;
          min-height: 36px;
        }
        .patrak-root .patrak-day-notes-add-row button:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .patrak-root .patrak-day-notes-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
          gap: 8px;
        }
        .patrak-root .patrak-day-notes-item {
          display: flex;
          align-items: end;
          gap: 4px;
        }
        .patrak-root .patrak-day-notes-item label {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 4px;
          font-size: 12px;
          color: #0f172a;
        }
        .patrak-root .patrak-day-notes-item span {
          display: flex;
          justify-content: space-between;
          gap: 8px;
          font-weight: 700;
        }
        .patrak-root .patrak-day-notes-item em {
          font-style: normal;
          font-weight: 600;
          color: #1d4ed8;
        }
        .patrak-root .patrak-day-notes-item input {
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          padding: 6px 8px;
          font-size: 13px;
          color: #0f172a;
          background: #fff;
          width: 100%;
        }
        .patrak-root .patrak-day-notes-remove {
          border: 1px solid #fecaca;
          background: #fff1f2;
          color: #be123c;
          border-radius: 8px;
          width: 34px;
          height: 34px;
          font-size: 18px;
          line-height: 1;
          cursor: pointer;
          flex-shrink: 0;
        }
        .patrak-root .patrak-day-notes-empty {
          margin: 0;
          font-size: 12px;
          color: #64748b;
        }
        .patrak-root .patrak-day-notes-status {
          margin: 8px 0 0;
          font-size: 12px;
          color: #166534;
        }
        .patrak-root .patrak-w-gr { width: 13mm; }
        .patrak-root .patrak-w-dob { width: 15mm; }
        .patrak-root .patrak-w-name { width: auto; }
        .patrak-root .patrak-w-caste { width: 20mm; }
        .patrak-root .patrak-w-cat { width: 13mm; }
        .patrak-root .patrak-w-ser { width: 9mm; }
        .patrak-root .patrak-w-date { width: 10mm; }
        .patrak-root .patrak-w-sign { width: 12mm; }
        .patrak-root .patrak-w-sum { width: 13.5mm; max-width: 13.5mm; }
        .patrak-root .patrak-w-note { width: 11mm; }
        .patrak-root .patrak-foot-lbl { font-weight: 700; font-size: 9.5pt; }
        .patrak-root .patrak-summary-row td { font-size: 8.5pt; }
        .patrak-root .patrak-summary-lbl {
          text-align: left !important;
          padding-left: 3px !important;
          font-weight: 600;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .patrak-root .patrak-summary-row .patrak-name-cell {
          white-space: nowrap;
          text-align: left;
          font-size: var(--patrak-fs-summary, 11pt);
          font-weight: 600;
          line-height: 1.1;
        }

        .patrak-root .patrak-rpt-title {
          text-align: center;
          font-size: 10pt;
          font-weight: 700;
          margin: 2mm 0 3mm;
        }
        .patrak-root .patrak-sec-title {
          text-align: center;
          font-size: 10pt;
          font-weight: 700;
          margin: 4mm 0 2mm;
        }
        .patrak-root .patrak-sec-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin: 5mm 0 2mm;
        }
        .patrak-root .patrak-sec-title-inline {
          margin: 0;
          text-align: left;
          flex: 1;
        }
        .patrak-root .patrak-add-row {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          border: 1.5px dashed ${INK};
          background: #f0f7fa;
          color: ${INK};
          font-family: inherit;
          font-size: 12px;
          font-weight: 600;
          padding: 6px 12px;
          border-radius: 8px;
          cursor: pointer;
          white-space: nowrap;
        }
        .patrak-root .patrak-add-row:hover { background: #e2f0f5; }
        .patrak-root .patrak-add-row-below {
          width: 100%;
          justify-content: center;
          margin-top: 8px;
          padding: 8px 12px;
        }
        .patrak-root .patrak-add-ico {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: ${INK};
          color: #fff;
          font-size: 14px;
          line-height: 1;
          font-weight: 700;
        }
        .patrak-root .patrak-del-row {
          border: none;
          background: transparent;
          color: #b45353;
          font-size: 16px;
          font-weight: 700;
          line-height: 1;
          cursor: pointer;
          padding: 2px 6px;
          border-radius: 4px;
        }
        .patrak-root .patrak-del-row:hover { background: #fce8e8; }
        .patrak-root .patrak-w-act { width: 8mm; }
        .patrak-root .patrak-cell-inp {
          display: block;
          width: 100%;
          border: none;
          background: transparent;
          color: ${INK};
          font: inherit;
          font-size: inherit;
          padding: 0 1px;
          margin: 0;
          outline: none;
          box-sizing: border-box;
          min-width: 0;
        }
        .patrak-root .patrak-cell-inp::placeholder { color: ${INK}; opacity: 0.35; }
        .patrak-root .patrak-cell-inp:focus { background: #f5fbfd; }
        .patrak-root .patrak-adm td,
        .patrak-root .patrak-lev td { height: 6.5mm; vertical-align: middle; }
        .patrak-root .patrak-w-gr2 { width: 12mm; }
        .patrak-root .patrak-w-waiver { width: 8mm; }
        .patrak-root .patrak-w-sm { width: 6mm; }
        .patrak-root .patrak-w-pres { width: 8mm; }
        .patrak-root .patrak-adm { font-size: 10pt; margin-bottom: 3mm; }
        .patrak-root .patrak-lev { font-size: 9.5pt; }
        .patrak-root .patrak-w-ser2 { width: 10mm; }
        .patrak-root .patrak-w-date2,
        .patrak-root .patrak-w-note2 { width: 14mm; }
        .patrak-root .patrak-w-lev { width: 7mm; }
        .patrak-root .patrak-decl { text-align: center; font-size: 10pt; margin: 5mm 0 3mm; }
        .patrak-root .print-only { display: none; }

        @page patrak-legal {
          size: 8.5in 14in;
          margin: ${LEGAL.margin};
        }

        @page {
          size: 8.5in 14in;
          margin: ${LEGAL.margin};
        }

        @media print {
          @page patrak-legal {
            size: 8.5in 14in;
            margin: ${LEGAL.margin};
          }
          @page {
            size: 8.5in 14in;
            margin: ${LEGAL.margin};
          }

          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
          }

          .print-area {
            position: static !important;
            inset: auto !important;
            width: ${LEGAL.w} !important;
            max-width: ${LEGAL.w} !important;
            height: auto !important;
            overflow: visible !important;
            background: #fff !important;
          }

          .patrak-root {
            width: ${LEGAL.w} !important;
            max-width: ${LEGAL.w} !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
          }

          .patrak-root .patrak-sheet,
          .patrak-root .patrak-portrait,
          .patrak-root .patrak-landscape,
          .patrak-root .patrak-reg-left-sheet,
          .patrak-root .patrak-reg-right-sheet {
            page: patrak-legal;
            margin: 0 !important;
            box-shadow: none !important;
            border: none !important;
            width: ${LEGAL.w} !important;
            max-width: ${LEGAL.w} !important;
            height: ${LEGAL.h} !important;
            min-height: ${LEGAL.h} !important;
            max-height: ${LEGAL.h} !important;
            padding: ${LEGAL.padY} ${LEGAL.padX} !important;
            overflow: hidden !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          .patrak-root .patrak-sheet-last {
            page-break-after: auto !important;
            break-after: auto !important;
          }
          .patrak-root .patrak-spread-join {
            display: block !important;
            width: ${LEGAL.w} !important;
            max-width: ${LEGAL.w} !important;
          }
          .patrak-root .patrak-join-fold { display: none !important; }
          .patrak-root .patrak-reg-left-sheet {
            padding: ${LEGAL.padY} 1.5mm ${LEGAL.padY} 4.5mm !important;
          }
          .patrak-root .patrak-reg-right-sheet {
            padding: ${LEGAL.padY} 4.5mm ${LEGAL.padY} 1.5mm !important;
          }
          .patrak-root .patrak-screen-label { display: none !important; }

          /* Keep fallbacks only — per-spread inline --patrak-row-h / colhdr override these. */
          .patrak-root .patrak-reg-page:not([style*="--patrak-row-h"]) {
            --patrak-meta-h: 7mm;
            --patrak-colhdr-h: 36mm;
            --patrak-row-h: 5.8mm;
            --patrak-foot-h: 5mm;
          }

          .patrak-root .patrak-title { font-size: var(--patrak-fs-title, 13pt); margin-bottom: 2mm; }
          .patrak-root .patrak-meta { font-size: 9.5pt; margin-bottom: 2mm; gap: 1.5mm 4mm; }
          .patrak-root .patrak-summary.patrak-sheet,
          .patrak-root .patrak-summary.patrak-portrait {
            height: auto !important;
            min-height: 0 !important;
            max-height: ${LEGAL.h} !important;
            overflow: hidden !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            page-break-after: always !important;
            break-after: page !important;
          }
          .patrak-root .patrak-summary .patrak-move {
            flex: none !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          .patrak-root .patrak-summary .patrak-move thead {
            display: table-row-group !important;
          }
          .patrak-root .patrak-summary .patrak-keep-footer {
            margin-top: 4mm !important;
            page-break-before: avoid !important;
            break-before: avoid !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          .patrak-root .patrak-summary .patrak-cls-title,
          .patrak-root .patrak-summary .patrak-cls,
          .patrak-root .patrak-summary .patrak-sigs {
            page-break-before: avoid !important;
            break-before: avoid !important;
            page-break-after: avoid !important;
            break-after: avoid !important;
          }
          .patrak-root .patrak-move { font-size: 9.5pt; margin-bottom: 3mm; }
          .patrak-root .patrak-summary .patrak-move tbody td {
            height: 10mm !important;
            min-height: 10mm !important;
            max-height: 10.5mm !important;
          }
          .patrak-root .patrak-summary .patrak-move thead .patrak-vhdr {
            height: 30mm !important;
            max-height: 30mm !important;
          }
          .patrak-root .patrak-move td,
          .patrak-root .patrak-move th { padding: 1px 2px; }
          .patrak-root .patrak-cls-title { font-size: 11pt; margin: 3mm 0 2mm; }
          .patrak-root .patrak-cls { font-size: 10pt; margin-bottom: 2mm; }
          .patrak-root .patrak-cls td { height: 10mm; }
          .patrak-root .patrak-sigs {
            margin-top: 8mm !important;
            padding-top: 6mm !important;
            font-size: 10pt;
            page-break-before: avoid !important;
            break-before: avoid !important;
          }
          .patrak-root .patrak-sigs-rpt {
            margin-top: 4mm !important;
            padding-top: 4mm !important;
          }

          .patrak-root .patrak-sec-title { font-size: 11pt; margin: 3mm 0 2mm; }
          .patrak-root .patrak-adm { font-size: 10pt; margin-bottom: 3mm; }
          .patrak-root .patrak-lev { font-size: 9.5pt; }
          .patrak-root .patrak-adm td,
          .patrak-root .patrak-lev td { height: 8mm; }
          .patrak-root .patrak-decl { font-size: 10pt; margin: 4mm 0 3mm; }

          .patrak-root,
          .patrak-root * {
            visibility: visible !important;
            print-color-adjust: exact !important;
            -webkit-print-color-adjust: exact !important;
          }
          .patrak-root .no-print { display: none !important; }
          .patrak-root .print-only { display: block !important; }
          .patrak-root .patrak-cell-inp,
          .patrak-root .patrak-hdr-dots-inp {
            background: transparent !important;
            box-shadow: none !important;
          }
        }

        @media screen {
          .patrak-root .patrak-screen-label {
            display: block;
            text-align: center;
            font-size: 11px;
            font-weight: 600;
            color: #64748b;
            margin: 0 auto 8px;
            max-width: none;
            letter-spacing: 0.02em;
          }
          .patrak-root {
            padding: 8px 12px 24px;
            box-sizing: border-box;
            background: #e8ecf0;
            border-radius: 12px;
          }
          .patrak-root .patrak-sheet {
            margin-left: auto;
            margin-right: auto;
          }
          .patrak-root .patrak-spread-join {
            display: flex;
            flex-direction: row;
            align-items: stretch;
            justify-content: center;
            width: max-content;
            max-width: none;
            margin: 0 auto 28px;
            overflow: visible;
          }
          .patrak-root .patrak-spread-join .patrak-sheet {
            margin: 0 !important;
            page-break-after: auto;
            break-after: auto;
            box-shadow: 0 6px 24px rgba(0,0,0,.12);
          }
          .patrak-root .patrak-reg-left-sheet {
            border-right: none !important;
            padding: ${LEGAL.padY} 2mm ${LEGAL.padY} ${LEGAL.padX};
            border-top-right-radius: 0;
            border-bottom-right-radius: 0;
          }
          .patrak-root .patrak-reg-right-sheet {
            border-left: none !important;
            padding: ${LEGAL.padY} ${LEGAL.padX} ${LEGAL.padY} 2mm;
            border-top-left-radius: 0;
            border-bottom-left-radius: 0;
          }
          .patrak-root .patrak-join-fold {
            display: block;
            width: 2.4mm;
            min-width: 2.4mm;
            align-self: stretch;
            background: linear-gradient(90deg, #c5d8e0, #e8f2f6 40%, #e8f2f6 60%, #c5d8e0);
            border-top: 1px solid #d8e2e8;
            border-bottom: 1px solid #d8e2e8;
            box-shadow: inset 0 0 6px rgba(26, 95, 122, 0.18);
          }
        }
      `}</style>
    </div>
  );
}
