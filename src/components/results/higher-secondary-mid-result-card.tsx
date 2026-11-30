"use client";

import { studentFullNameGu } from "@/lib/student-names";
import { toLatinDigits } from "@/lib/digits";
import { RESULT_PASS_PERCENTAGE } from "@/lib/results/config";
import { isSubjectPassing } from "@/lib/results/exam-rules";

export type HigherSecondaryTermPrintData = {
  class: {
    id: string;
    name: string;
    standard: string;
    section: string;
    stream?: string | null;
    academicYear: string;
  };
  term: {
    key: string;
    labelEn: string;
    labelGu: string;
    role: "component" | "final";
    maxMarks: number;
    internalMax?: number;
    totalMax?: number;
    marksDisplay?: "split" | "total" | "paper";
  };
  students: HigherSecondaryTermStudent[];
};

type HigherSecondaryTermStudent = {
  studentId: string;
  firstName: string;
  middleName?: string | null;
  surname: string;
  firstNameGu?: string | null;
  middleNameGu?: string | null;
  surnameGu?: string | null;
  rollNumber?: string | null;
  grNumber?: string | null;
  dateOfBirth?: string | null;
  subjectMarks: Array<{
    subjectCode: string;
    subjectName: string;
    subjectType: "numeric" | "grade";
    termValue: number | null;
    internalValue?: number | null;
    isAbsent?: boolean;
  }>;
};

/** Official Songadh HS mid-result header (physical 3-up card). */
const SONGADH_HS_CARD = {
  trust: "સાર્વજનિક એજ્યુકેશન સોસાયટી સંચાલિત",
  school: "સાર્વજનિક હાઈસ્કૂલ ફોર્ટ - સોનગઢ, જી - તાપી",
  indexNo: "167",
  section: "ઉચ્ચતર માધ્યમિક વિભાગ",
} as const;

function toGuDigits(value: string | number | null | undefined): string {
  return toLatinDigits(value);
}

function markIsAbsent(
  mark: { isAbsent?: boolean } | null | undefined,
): boolean {
  return Boolean(mark?.isAbsent);
}

function obtainedMark(
  mark: HigherSecondaryTermStudent["subjectMarks"][number],
  mode: "split" | "total" | "paper" = "total",
): number | null {
  if (markIsAbsent(mark)) return 0;
  if (mode === "paper") {
    return mark.termValue == null ? null : Number(mark.termValue);
  }
  if (mark.termValue == null && mark.internalValue == null) return null;
  return Number(mark.termValue || 0) + Number(mark.internalValue || 0);
}

function resolveDisplayMode(
  term: HigherSecondaryTermPrintData["term"],
): "split" | "total" | "paper" {
  if (
    term.marksDisplay === "split" ||
    term.marksDisplay === "total" ||
    term.marksDisplay === "paper"
  ) {
    return term.marksDisplay;
  }
  return (term.internalMax ?? 0) > 0 ? "split" : "paper";
}

function perSubjectOutOf(
  term: HigherSecondaryTermPrintData["term"],
  mode: "split" | "total" | "paper",
): number {
  if (mode === "paper") return Number(term.maxMarks || 0);
  if (mode === "split") {
    return (
      Number(term.totalMax) ||
      Number(term.maxMarks || 0) + Number(term.internalMax || 0)
    );
  }
  return (
    Number(term.totalMax) ||
    Number(term.maxMarks || 0) + Number(term.internalMax || 0)
  );
}

function studentSummary(
  student: HigherSecondaryTermStudent,
  perSubjectMax: number,
  mode: "split" | "total" | "paper",
) {
  const numeric = student.subjectMarks.filter(
    (subject) => subject.subjectType === "numeric",
  );
  const values = numeric.map((mark) => obtainedMark(mark, mode));
  const complete =
    numeric.length > 0 &&
    numeric.every((mark, index) => markIsAbsent(mark) || values[index] != null);
  const total = values.reduce<number>((sum, value) => sum + Number(value || 0), 0);
  // Every subject ≥33/100 (33% of max). One subject below → નાપાસ.
  const passed =
    complete &&
    numeric.every((mark, index) => {
      if (markIsAbsent(mark)) return false;
      const got = values[index];
      if (got == null) return false;
      return isSubjectPassing(Number(got), perSubjectMax);
    });
  return {
    complete,
    passed,
    total,
    max: numeric.length * perSubjectMax,
    passMarks: Math.ceil((RESULT_PASS_PERCENTAGE / 100) * perSubjectMax - 1e-9),
  };
}

function formatAcademicYear(year: string): string {
  const raw = String(year || "").trim();
  if (!raw) return "";
  // 2025-26 / 2025–26 → 2025/2026
  const m = raw.match(/^(\d{4})\s*[-–/]\s*(\d{2,4})$/);
  if (m) {
    const start = m[1]!;
    const endRaw = m[2]!;
    const end =
      endRaw.length === 2 ? `${start.slice(0, 2)}${endRaw}` : endRaw;
    return `${toGuDigits(start)}/${toGuDigits(end)}`;
  }
  return toGuDigits(raw);
}

function MidResultCard({
  data,
  student,
  rank,
}: {
  data: HigherSecondaryTermPrintData;
  student: HigherSecondaryTermStudent;
  rank: number | null;
}) {
  const mode = resolveDisplayMode(data.term);
  // Physical mid card is always વિષય | ગુણ | મેળવેલ ગુણ (paper out-of)
  const cardMode: "paper" | "total" =
    mode === "split" ? "total" : mode === "total" ? "total" : "paper";
  const perSubjectMax = perSubjectOutOf(data.term, mode === "split" ? "total" : mode);
  const numericSubjects = student.subjectMarks.filter(
    (subject) => subject.subjectType === "numeric",
  );
  const rows: Array<(typeof numericSubjects)[number] | null> = [
    ...numericSubjects,
    ...Array.from({ length: Math.max(0, 7 - numericSubjects.length) }, () => null),
  ].slice(0, Math.max(7, numericSubjects.length));
  const summary = studentSummary(student, perSubjectMax, cardMode);
  const resultLabel = !summary.complete
    ? "અપૂર્ણ"
    : summary.passed
      ? "પાસ"
      : "નાપાસ";

  return (
    <article className="hs-mid-card">
      <header className="hs-mid-header">
        <p className="hs-mid-trust">{SONGADH_HS_CARD.trust}</p>
        <h2>{SONGADH_HS_CARD.school}</h2>
        <p className="hs-mid-index">
          શાળા ઇન્ડેક્ષ નંબર :- {toGuDigits(SONGADH_HS_CARD.indexNo)}
        </p>
        <p className="hs-mid-section">{SONGADH_HS_CARD.section}</p>
        <p className="hs-mid-exam">
          {/પરીક્ષા/.test(data.term.labelGu)
            ? data.term.labelGu
            : `${data.term.labelGu} પરીક્ષા`}{" "}
          પરિણામ –{formatAcademicYear(data.class.academicYear)}
        </p>
      </header>

      <table className="hs-mid-info">
        <tbody>
          <tr>
            <td colSpan={6} className="hs-mid-name">
              વિદ્યાર્થીનું નામ :- <strong>{studentFullNameGu(student)}</strong>
            </td>
          </tr>
          <tr>
            <td colSpan={3}>
              જી.આર. નંબર :- <b>{toGuDigits(student.grNumber)}</b>
            </td>
            <td colSpan={3}>
              જન્મ તારીખ :- <b>{toGuDigits(student.dateOfBirth)}</b>
            </td>
          </tr>
          <tr>
            <td colSpan={2}>
              રોલ નંબર :- <b>{toGuDigits(student.rollNumber)}</b>
            </td>
            <td colSpan={2} className="hs-mid-center">
              ધોરણ-{toGuDigits(data.class.standard)}
            </td>
            <td colSpan={2} className="hs-mid-center">
              વર્ગ - {data.class.section || "—"}
            </td>
          </tr>
        </tbody>
      </table>

      <table className="hs-mid-table">
        <thead>
          <tr>
            <th>વિષય</th>
            <th>ગુણ</th>
            <th>મેળવેલ ગુણ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((subject, index) => (
            <tr key={subject?.subjectCode || `blank-${index}`}>
              <td className="hs-mid-sub">{subject?.subjectName || ""}</td>
              <td>{subject ? toGuDigits(perSubjectMax) : ""}</td>
              <td>
                {subject
                  ? markIsAbsent(subject)
                    ? "AB"
                    : toGuDigits(obtainedMark(subject, cardMode))
                  : ""}
              </td>
            </tr>
          ))}
          <tr className="hs-mid-total">
            <td className="hs-mid-sub">કુલ ગુણ</td>
            <td>{toGuDigits(summary.max)}</td>
            <td>{toGuDigits(summary.total)}</td>
          </tr>
        </tbody>
      </table>

      <table className="hs-mid-result">
        <tbody>
          <tr>
            <td>
              પરિણામ :- <b>{resultLabel}</b>
            </td>
            <td>
              રેન્ક :- <b>{rank == null ? "" : toGuDigits(rank)}</b>
            </td>
          </tr>
        </tbody>
      </table>

      <table className="hs-mid-sign">
        <tbody>
          <tr>
            <td>વર્ગ શિક્ષકની સહી</td>
            <td>આચાર્યશ્રીની સહી</td>
          </tr>
          <tr>
            <td>વાલીની સહી</td>
            <td>વિદ્યાર્થીની સહી</td>
          </tr>
        </tbody>
      </table>
    </article>
  );
}

export function HigherSecondaryMidResultCards({
  data,
  orientation = "landscape",
}: {
  data: HigherSecondaryTermPrintData;
  orientation?: "portrait" | "landscape";
}) {
  const isLandscape = orientation !== "portrait";
  const perPage = isLandscape ? 3 : 1;
  const mode = resolveDisplayMode(data.term);
  const cardMode: "paper" | "total" =
    mode === "split" ? "total" : mode === "total" ? "total" : "paper";
  const perSubjectMax = perSubjectOutOf(
    data.term,
    mode === "split" ? "total" : mode,
  );
  const ranked = data.students
    .map((student) => ({
      id: student.studentId,
      ...studentSummary(student, perSubjectMax, cardMode),
    }))
    .filter((student) => student.complete)
    .sort((a, b) => b.total - a.total);
  const ranks = new Map<string, number>();
  ranked.forEach((student, index) => {
    const previous = ranked[index - 1];
    ranks.set(
      student.id,
      previous && previous.total === student.total
        ? ranks.get(previous.id) || index + 1
        : index + 1,
    );
  });

  const pages: HigherSecondaryTermStudent[][] = [];
  for (let index = 0; index < data.students.length; index += perPage) {
    pages.push(data.students.slice(index, index + perPage));
  }
  if (pages.length === 0) pages.push([]);

  return (
    <div
      className={`hs-mid-pages ${isLandscape ? "hs-mid-landscape" : "hs-mid-portrait"}`}
    >
      {pages.map((students, pageIndex) => {
        const slots: Array<HigherSecondaryTermStudent | null> = isLandscape
          ? [students[0] || null, students[1] || null, students[2] || null]
          : [students[0] || null];
        return (
          <section className="hs-mid-page" key={`hs-mid-page-${pageIndex}`}>
            {slots.map((student, slotIndex) => (
              <div className="hs-mid-slot" key={`slot-${pageIndex}-${slotIndex}`}>
                {isLandscape && slotIndex > 0 ? (
                  <div className="hs-mid-cut" aria-hidden="true">
                    <span className="hs-mid-cut-tick" />
                    <span className="hs-mid-cut-line" />
                    <span className="hs-mid-cut-tick" />
                  </div>
                ) : null}
                {student ? (
                  <MidResultCard
                    data={data}
                    student={student}
                    rank={ranks.get(student.studentId) ?? null}
                  />
                ) : (
                  <div className="hs-mid-card hs-mid-card-empty" />
                )}
              </div>
            ))}
          </section>
        );
      })}

      <style jsx global>{`
        .hs-mid-pages {
          font-family: "Noto Sans Gujarati", "Nirmala UI", "Shruti", sans-serif;
          color: #000;
        }
        /* Exact A4 landscape sheet: 297mm × 210mm (@page margin 0) */
        .hs-mid-landscape .hs-mid-page {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          align-items: stretch;
          width: 297mm;
          height: 210mm;
          margin: 0 auto 10mm;
          padding: 4mm 3mm;
          gap: 0;
          overflow: hidden;
          background: #fff;
          box-sizing: border-box;
          box-shadow: 0 4px 18px rgba(15, 23, 42, 0.12);
        }
        /* Exact A4 portrait sheet: 210mm × 297mm — 1 card */
        .hs-mid-portrait .hs-mid-page {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          align-items: stretch;
          width: 210mm;
          height: 297mm;
          margin: 0 auto 10mm;
          padding: 8mm 10mm;
          gap: 0;
          overflow: hidden;
          background: #fff;
          box-sizing: border-box;
          box-shadow: 0 4px 18px rgba(15, 23, 42, 0.12);
        }
        .hs-mid-slot {
          position: relative;
          display: flex;
          min-width: 0;
          height: 100%;
          box-sizing: border-box;
        }
        /* Cut gutter between cards 2 & 3 */
        .hs-mid-slot:nth-child(1) .hs-mid-card,
        .hs-mid-slot:nth-child(1) .hs-mid-card-empty {
          margin-left: 0;
        }
        .hs-mid-slot:nth-child(n + 2) .hs-mid-card,
        .hs-mid-slot:nth-child(n + 2) .hs-mid-card-empty {
          margin-left: 3.5mm;
        }
        .hs-mid-cut {
          position: absolute;
          left: 0;
          top: 0;
          bottom: 0;
          width: 3.5mm;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: space-between;
          padding: 1.5mm 0;
          z-index: 2;
          pointer-events: none;
          box-sizing: border-box;
        }
        .hs-mid-cut-line {
          flex: 1 1 auto;
          width: 0;
          border-left: 1.2px dashed #555;
          margin: 0.8mm 0;
        }
        .hs-mid-cut-tick {
          flex: 0 0 auto;
          width: 2.6mm;
          height: 0;
          border-top: 1.2px solid #555;
        }
        .hs-mid-card {
          display: flex;
          flex-direction: column;
          flex: 1 1 auto;
          min-width: 0;
          width: 100%;
          height: 100%;
          border: 1.15px solid #000;
          background: #fff;
          box-sizing: border-box;
          overflow: hidden;
        }
        .hs-mid-card-empty {
          border-style: dashed;
          border-color: #d1d5db;
          background: transparent;
        }
        .hs-mid-header {
          flex: 0 0 auto;
          padding: 1.8mm 1.5mm 1.3mm;
          text-align: center;
          line-height: 1.15;
        }
        .hs-mid-header p,
        .hs-mid-header h2 {
          margin: 0;
        }
        .hs-mid-trust {
          font-size: 6.8px;
          font-weight: 700;
        }
        .hs-mid-header h2 {
          margin-top: 0.5mm;
          font-size: 10px;
          font-weight: 800;
          line-height: 1.2;
        }
        .hs-mid-index {
          margin-top: 0.55mm !important;
          color: #c00000;
          font-size: 7.8px !important;
          font-weight: 800;
        }
        .hs-mid-section {
          margin-top: 0.45mm !important;
          font-size: 8.2px !important;
          font-weight: 800;
        }
        .hs-mid-exam {
          margin-top: 0.7mm !important;
          font-size: 8.2px !important;
          font-weight: 800;
        }
        .hs-mid-info,
        .hs-mid-table,
        .hs-mid-result,
        .hs-mid-sign {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
        }
        .hs-mid-info {
          flex: 0 0 auto;
          font-size: 7px;
          border-top: 1px solid #000;
        }
        .hs-mid-info td {
          border: 1px solid #000;
          padding: 0.9mm 1.1mm;
          vertical-align: middle;
          line-height: 1.2;
        }
        .hs-mid-name {
          text-align: left;
          font-size: 7.2px;
        }
        .hs-mid-name strong {
          font-weight: 800;
        }
        .hs-mid-center {
          text-align: center;
          font-weight: 700;
        }
        .hs-mid-table {
          flex: 1 1 auto;
          font-size: 7.4px;
        }
        .hs-mid-table th,
        .hs-mid-table td {
          border: 1px solid #000;
          padding: 0.55mm 0.9mm;
          text-align: center;
          vertical-align: middle;
          height: 5.8mm;
          box-sizing: border-box;
        }
        .hs-mid-table th {
          font-weight: 800;
          height: 6mm;
        }
        .hs-mid-table th:first-child,
        .hs-mid-table td.hs-mid-sub {
          width: 54%;
          text-align: left;
          padding-left: 1.4mm;
          font-weight: 600;
        }
        .hs-mid-table th:nth-child(2),
        .hs-mid-table td:nth-child(2) {
          width: 18%;
        }
        .hs-mid-table th:nth-child(3),
        .hs-mid-table td:nth-child(3) {
          width: 28%;
        }
        .hs-mid-total td {
          font-weight: 800;
        }
        .hs-mid-result {
          flex: 0 0 auto;
          font-size: 7.6px;
        }
        .hs-mid-result td {
          border: 1px solid #000;
          padding: 1mm 1.2mm;
          font-weight: 700;
          width: 50%;
        }
        .hs-mid-sign {
          flex: 0 0 auto;
          margin-top: auto;
          font-size: 6.8px;
          font-weight: 700;
        }
        .hs-mid-sign td {
          border: 1px solid #000;
          height: 13mm;
          padding: 0.9mm 1mm;
          text-align: center;
          vertical-align: top;
          width: 50%;
        }
        /* Portrait: larger type for single full-page card */
        .hs-mid-portrait .hs-mid-trust {
          font-size: 9px;
        }
        .hs-mid-portrait .hs-mid-header h2 {
          font-size: 14px;
        }
        .hs-mid-portrait .hs-mid-index,
        .hs-mid-portrait .hs-mid-section,
        .hs-mid-portrait .hs-mid-exam {
          font-size: 11px !important;
        }
        .hs-mid-portrait .hs-mid-info {
          font-size: 10px;
        }
        .hs-mid-portrait .hs-mid-name {
          font-size: 11px;
        }
        .hs-mid-portrait .hs-mid-table {
          font-size: 11px;
        }
        .hs-mid-portrait .hs-mid-table th,
        .hs-mid-portrait .hs-mid-table td {
          height: 9mm;
          padding: 1.2mm 2mm;
        }
        .hs-mid-portrait .hs-mid-result {
          font-size: 11px;
        }
        .hs-mid-portrait .hs-mid-sign {
          font-size: 10px;
        }
        .hs-mid-portrait .hs-mid-sign td {
          height: 22mm;
        }
        .hs-mid-portrait .hs-mid-slot:nth-child(n + 2) .hs-mid-card,
        .hs-mid-portrait .hs-mid-slot:nth-child(n + 2) .hs-mid-card-empty {
          margin-left: 0;
        }
        @media print {
          .hs-mid-landscape {
            width: 297mm !important;
          }
          .hs-mid-portrait {
            width: 210mm !important;
          }
          .hs-mid-landscape .hs-mid-page {
            width: 297mm !important;
            height: 210mm !important;
            min-height: 210mm !important;
            max-height: 210mm !important;
            margin: 0 !important;
            padding: 4mm 3mm !important;
            box-shadow: none !important;
            page-break-after: always;
            break-after: page;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .hs-mid-portrait .hs-mid-page {
            width: 210mm !important;
            height: 297mm !important;
            min-height: 297mm !important;
            max-height: 297mm !important;
            margin: 0 !important;
            padding: 8mm 10mm !important;
            box-shadow: none !important;
            page-break-after: always;
            break-after: page;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .hs-mid-page:last-child {
            page-break-after: auto;
            break-after: auto;
          }
          .hs-mid-slot,
          .hs-mid-card {
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .hs-mid-cut-line {
            border-left-color: #333 !important;
          }
          .hs-mid-cut-tick {
            border-top-color: #333 !important;
          }
          .hs-mid-card-empty {
            border-color: transparent !important;
          }
        }
        @page {
          size: ${isLandscape ? "A4 landscape" : "A4 portrait"};
          margin: 0;
        }
      `}</style>
    </div>
  );
}
