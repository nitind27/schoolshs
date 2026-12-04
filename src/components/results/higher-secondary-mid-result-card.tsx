"use client";

import { studentFullNameGu } from "@/lib/student-names";
import { toLatinDigits } from "@/lib/digits";
import { isSubjectPassing, requiredMarksForTotal } from "@/lib/results/exam-rules";
import { ResultVerifyQr } from "@/components/results/result-verify-qr";
import { resultVerificationCode } from "@/lib/results/verify-token";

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
    passMarks?: number;
    marksDisplay?: "split" | "total" | "paper";
  };
  students: HigherSecondaryTermStudent[];
};

type HigherSecondaryTermStudent = {
  studentId: string;
  verifyToken?: string | null;
  firstName: string;
  middleName?: string | null;
  surname: string;
  firstNameGu?: string | null;
  middleNameGu?: string | null;
  surnameGu?: string | null;
  rollNumber?: string | null;
  examSeatNumber?: string | null;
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
  trust: "સાર્વજનિક એજયુકેશન સોસાયટી સંચાલિત",
  school: "સાર્વજનિક હાઇસ્કૂલ ફોર્ટ - સોનગઢ, જી - તાપી",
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
  _mode: "split" | "total" | "paper" = "total",
): number | null {
  if (markIsAbsent(mark)) return 0;
  const paper =
    mark.termValue == null || !Number.isFinite(Number(mark.termValue))
      ? null
      : Number(mark.termValue);
  const internal =
    mark.internalValue == null || !Number.isFinite(Number(mark.internalValue))
      ? null
      : Number(mark.internalValue);
  // Display-only: if marks exist, add internal when present (no DB write)
  if (paper == null && internal == null) return null;
  if (paper != null) return paper + (internal ?? 0);
  return internal;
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
  explicitPassMarks?: number,
) {
  const numeric = student.subjectMarks.filter(
    (subject) => subject.subjectType === "numeric",
  );
  const values = numeric.map((mark) => obtainedMark(mark, mode));
  const complete =
    numeric.length > 0 &&
    numeric.every((mark, index) => markIsAbsent(mark) || values[index] != null);
  const total = values.reduce<number>((sum, value) => sum + Number(value || 0), 0);
  // Every subject clears configured passMarks (or default: 17/50, 26/80, 33/100).
  const passed =
    complete &&
    numeric.every((mark, index) => {
      if (markIsAbsent(mark)) return false;
      const got = values[index];
      if (got == null) return false;
      return isSubjectPassing(Number(got), perSubjectMax, undefined, explicitPassMarks);
    });
  return {
    complete,
    passed,
    total,
    max: numeric.length * perSubjectMax,
    passMarks:
      explicitPassMarks && explicitPassMarks > 0
        ? explicitPassMarks
        : requiredMarksForTotal(perSubjectMax),
  };
}

function formatDob(value: string | null | undefined): string {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return `${toGuDigits(iso[3])}-${toGuDigits(iso[2])}-${toGuDigits(iso[1])}`;
  }
  return toGuDigits(raw);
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
  compact = true,
}: {
  data: HigherSecondaryTermPrintData;
  student: HigherSecondaryTermStudent;
  rank: number | null;
  compact?: boolean;
}) {
  const mode = resolveDisplayMode(data.term);
  // Physical mid card is always વિષય | ગુણ | મેળવેલ ગુણ
  const cardMode: "paper" | "total" =
    mode === "split" ? "total" : mode === "total" ? "total" : "paper";
  const numericSubjects = student.subjectMarks.filter(
    (subject) => subject.subjectType === "numeric",
  );
  // If any subject has internal marks, show out-of as paper+internal total
  const hasInternalMarks = numericSubjects.some(
    (s) => s.internalValue != null && Number.isFinite(Number(s.internalValue)),
  );
  const perSubjectMax = perSubjectOutOf(
    data.term,
    hasInternalMarks || mode === "split" ? "total" : cardMode,
  );
  const rows: Array<(typeof numericSubjects)[number] | null> = [
    ...numericSubjects,
    ...Array.from({ length: Math.max(0, 7 - numericSubjects.length) }, () => null),
  ].slice(0, Math.max(7, numericSubjects.length));
  const isDense = rows.length > 7;
  const summary = studentSummary(
    student,
    perSubjectMax,
    cardMode,
    data.term.passMarks,
  );
  const resultLabel = !summary.complete
    ? "અપૂર્ણ"
    : summary.passed
      ? "પાસ"
      : "નાપાસ";

  const examTitle = /પરીક્ષા/.test(data.term.labelGu)
    ? data.term.labelGu
    : `${data.term.labelGu} પરીક્ષા`;

  return (
    <article className={`hs-mid-card${isDense ? " hs-mid-dense" : ""}`}>
      <table className="hs-mid-sheet">
        <colgroup>
          <col style={{ width: "34%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "20%" }} />
          <col style={{ width: "32%" }} />
        </colgroup>
        <tbody>
          <tr className="hs-mid-trust-row">
            <td colSpan={4} className="hs-mid-trust-cell">
              <p className="hs-mid-trust">{SONGADH_HS_CARD.trust}</p>
            </td>
          </tr>
          <tr className="hs-mid-header-row">
            <td colSpan={4} className="hs-mid-header-cell">
              <p className="hs-mid-school">{SONGADH_HS_CARD.school}</p>
              <p className="hs-mid-index">
                શાળા ઇન્ડેક્ષ નંબર : - {toGuDigits(SONGADH_HS_CARD.indexNo)}
              </p>
              <p className="hs-mid-section">{SONGADH_HS_CARD.section}</p>
              <p className="hs-mid-exam">
                {examTitle} પરિણામ --{formatAcademicYear(data.class.academicYear)}
              </p>
            </td>
          </tr>
          <tr className="hs-mid-name-row">
            <td className="hs-mid-name-label">વિદ્યાર્થીનું નામ :-</td>
            <td colSpan={3} className="hs-mid-name-value">
              {studentFullNameGu(student)}
            </td>
          </tr>
          <tr className="hs-mid-gr-row">
            <td colSpan={2} className="hs-mid-stack">
              <span>જી.આર. નંબર</span>
              <b>{toGuDigits(student.grNumber)}</b>
            </td>
            <td colSpan={2} className="hs-mid-stack">
              <span>જન્મ તારીખ</span>
              <b>{formatDob(student.dateOfBirth)}</b>
            </td>
          </tr>
          <tr className="hs-mid-meta-row">
            <td colSpan={2} className="hs-mid-center">
              રોલ નંબર :- <b>{toGuDigits(student.rollNumber)}</b>
            </td>
            <td className="hs-mid-center">
              ધોરણ-{toGuDigits(data.class.standard)}
            </td>
            <td className="hs-mid-center">
              વર્ગ - {data.class.section || "—"}
            </td>
          </tr>
          <tr className="hs-mid-gap-row" aria-hidden="true">
            <td colSpan={4} className="hs-mid-gap-band" />
          </tr>
          <tr className="hs-mid-th-row">
            <th colSpan={2}>વિષય</th>
            <th>ગુણ</th>
            <th>મેળવેલ ગુણ</th>
          </tr>
          {rows.map((subject, index) => {
            const got = subject ? obtainedMark(subject, cardMode) : null;
            const absent = subject ? markIsAbsent(subject) : false;
            // Below pass → red: 50→17 (Std 11 mid), 100→33 (Std 12 / converted)
            const belowPass =
              Boolean(subject) &&
              (absent ||
                (got != null &&
                  !isSubjectPassing(
                    Number(got),
                    perSubjectMax,
                    undefined,
                    data.term.passMarks,
                  )));
            return (
              <tr
                className="hs-mid-mark-row"
                key={subject?.subjectCode || `blank-${index}`}
              >
                <td colSpan={2} className="hs-mid-sub">
                  {subject?.subjectName || ""}
                </td>
                <td className="hs-mid-num">
                  {subject ? toGuDigits(perSubjectMax) : ""}
                </td>
                <td
                  className={`hs-mid-num${belowPass ? " hs-mid-fail-mark" : ""}`}
                >
                  {subject
                    ? absent
                      ? "AB"
                      : toGuDigits(got)
                    : ""}
                </td>
              </tr>
            );
          })}
          <tr className="hs-mid-gap-thin-row" aria-hidden="true">
            <td colSpan={4} className="hs-mid-gap-thin" />
          </tr>
          <tr className="hs-mid-total-row">
            <td colSpan={2} className="hs-mid-total-label">
              કુલ ગુણ
            </td>
            <td className="hs-mid-total-num">{toGuDigits(summary.max)}</td>
            <td className="hs-mid-total-num">{toGuDigits(summary.total)}</td>
          </tr>
          <tr className="hs-mid-gap-row" aria-hidden="true">
            <td colSpan={4} className="hs-mid-gap-band" />
          </tr>
          <tr className="hs-mid-result-row">
            <td colSpan={4} className="hs-mid-res-cell hs-mid-res-bar">
              <div className="hs-mid-res-grid">
                <div className="hs-mid-res-left">
                  <span className="hs-mid-res-label">પરિણામ :-</span>
                  <b className={resultLabel === "નાપાસ" ? "hs-mid-fail" : ""}>
                    {resultLabel}
                  </b>
                </div>
                <div className="hs-mid-res-right">
                  <span className="hs-mid-rank-lbl">રેન્ક :-</span>
                  <b>
                    {resultLabel === "પાસ" && rank != null
                      ? toGuDigits(rank)
                      : "\u00A0"}
                  </b>
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* 3 signatures only — વિદ્યાર્થીની સહી removed */}
      <div className="hs-mid-sign-wrap">
        <div className="hs-mid-sign-cell">વાલીની સહી</div>
        <div className="hs-mid-sign-cell">વર્ગ શિક્ષકની સહી</div>
        <div className="hs-mid-sign-cell">આચાર્યશ્રીની સહી</div>
      </div>
      {student.verifyToken ? (
        <div className={`hs-mid-verify${compact ? " hs-mid-verify-compact" : ""}`}>
          <div className="hs-mid-verify-text">
            <div className="hs-mid-verify-title">ઓનલાઈન પરિણામ ચકાસણી</div>
            <div className="hs-mid-verify-hint">Google Lens વડે QR સ્કેન કરો</div>
            <div className="hs-mid-verify-code">
              {resultVerificationCode(student.verifyToken)}
            </div>
          </div>
          <ResultVerifyQr
            token={student.verifyToken}
            sizeMm={compact ? 16.5 : 22}
            color="#000"
            showCaption={false}
          />
        </div>
      ) : null}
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
  // Rank ONLY for PASS students — fail students never get a rank or push ranks down
  const ranked = data.students
    .map((student) => ({
      id: student.studentId,
      ...studentSummary(student, perSubjectMax, cardMode, data.term.passMarks),
    }))
    .filter((student) => student.passed)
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
                {isLandscape && slotIndex > 0 && (student || slots[slotIndex - 1]) ? (
                  <div className="hs-mid-cut-guide" aria-hidden="true" />
                ) : null}
                {student ? (
                  <MidResultCard
                    data={data}
                    student={student}
                    rank={ranks.get(student.studentId) ?? null}
                    compact={isLandscape}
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
        /* A4 landscape 3-up matching physical card: 297×210mm, pad 15mm, gap 22mm → 3 cards ~74.33×180mm */
        .hs-mid-pages {
          font-family: "Noto Sans Gujarati", "Nirmala UI", "Shruti", Arial, sans-serif;
          color: #000;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .hs-mid-landscape {
          width: 297mm;
          margin: 0 auto;
        }
        .hs-mid-portrait {
          width: 210mm;
          margin: 0 auto;
        }
        .hs-mid-landscape .hs-mid-page {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          column-gap: 22mm;
          align-items: stretch;
          width: 297mm;
          height: 210mm;
          margin: 0 auto 12px;
          padding: 15mm 15mm;
          overflow: hidden;
          background: #fff;
          box-sizing: border-box;
          box-shadow: 0 4px 18px rgba(15, 23, 42, 0.12);
        }
        .hs-mid-landscape .hs-mid-page:last-child,
        .hs-mid-portrait .hs-mid-page:last-child {
          margin-bottom: 0;
        }
        .hs-mid-portrait .hs-mid-page {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          width: 210mm;
          height: 297mm;
          margin: 0 auto 12px;
          padding: 12mm 16mm;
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
        .hs-mid-cut-guide {
          position: absolute;
          left: -11mm;
          top: 0;
          bottom: 0;
          width: 0;
          border-left: 1px solid #222;
          pointer-events: none;
        }
        .hs-mid-card {
          display: flex;
          flex-direction: column;
          flex: 1 1 auto;
          min-width: 0;
          width: 100%;
          height: 100%;
          border: 1.1px solid #000;
          background: #fff;
          box-sizing: border-box;
          overflow: hidden;
          overflow-wrap: normal;
          word-break: normal;
        }
        .hs-mid-card-empty {
          border-style: dashed;
          border-color: #cbd5e1;
          background: transparent;
        }
        .hs-mid-sheet {
          width: 100%;
          border-collapse: collapse;
          border-spacing: 0;
          table-layout: fixed;
          flex: 0 0 auto;
        }
        .hs-mid-sheet th,
        .hs-mid-sheet td {
          border: 1px solid #000;
          color: #000;
          box-sizing: border-box;
          background: #fff;
          vertical-align: middle;
          overflow-wrap: normal;
          word-break: normal;
        }
        .hs-mid-sheet tr:first-child td {
          border-top: 0;
        }
        .hs-mid-sheet th:first-child,
        .hs-mid-sheet td:first-child {
          border-left: 0;
        }
        .hs-mid-sheet th:last-child,
        .hs-mid-sheet td:last-child {
          border-right: 0;
        }
        /* Signatures: 3 equal boxes — clean shared borders, no stepped joins */
        .hs-mid-sign-wrap {
          flex: 1 1 auto;
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          min-height: 18mm;
          margin-top: -1px;
          border-bottom: 1px solid #000;
          box-sizing: border-box;
          background: #fff;
        }
        .hs-mid-sign-cell {
          display: flex;
          align-items: flex-end;
          justify-content: center;
          min-width: 0;
          min-height: 18mm;
          padding: 1.5mm 1.2mm 2.4mm;
          border-top: 1px solid #000;
          border-right: 1px solid #000;
          box-sizing: border-box;
          text-align: center;
          font-size: 10.4px;
          font-weight: 700;
          line-height: 1.2;
          white-space: nowrap;
          color: #000;
        }
        .hs-mid-sign-cell:last-child {
          border-right: 0;
        }
        .hs-mid-verify {
          flex: 0 0 auto;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 3mm;
          margin-top: -1px;
          border-top: 1px solid #000;
          padding: 2mm 3.5mm;
          background: #fff;
          box-sizing: border-box;
        }
        .hs-mid-verify-compact {
          gap: 2mm;
          padding: 1.2mm 1.5mm;
        }
        .hs-mid-verify-text {
          min-width: 0;
          color: #111;
          line-height: 1.32;
          font-size: 11px;
        }
        .hs-mid-verify-compact .hs-mid-verify-text {
          font-size: 8.6px;
        }
        .hs-mid-verify-title {
          font-weight: 800;
        }
        .hs-mid-verify-hint {
          font-weight: 600;
          opacity: 0.85;
        }
        .hs-mid-verify-code {
          font-family: monospace;
          font-weight: 700;
          font-size: 10px;
        }
        .hs-mid-verify-compact .hs-mid-verify-code {
          font-size: 8px;
        }
        /* Header rows (Row 1 = Trust box, Row 2 = School/Index/Section/Exam box) */
        .hs-mid-trust-cell {
          height: 8.5mm;
          padding: 0.9mm 1mm !important;
          text-align: center;
        }
        /* Header colors matched to physical Songadh HS card */
        .hs-mid-trust {
          margin: 0 !important;
          color: #1d4ed8 !important;
          font-size: 12.5px;
          font-weight: 700;
          line-height: 1.2;
          white-space: nowrap;
        }
        .hs-mid-header-cell {
          height: 25mm;
          padding: 1.4mm 1mm !important;
          text-align: center;
        }
        .hs-mid-header-cell p {
          margin: 0;
          font-weight: 700;
          line-height: 1.28;
        }
        .hs-mid-school {
          color: #1e3a8a !important;
          font-size: 11.4px;
          font-weight: 700;
        }
        .hs-mid-index {
          margin-top: 1mm !important;
          color: #9a4a1c !important;
          font-size: 10.8px;
          font-weight: 700;
        }
        .hs-mid-section {
          margin-top: 0.9mm !important;
          color: #7a1212 !important;
          font-size: 11.6px;
          font-weight: 700;
        }
        .hs-mid-exam {
          margin-top: 0.9mm !important;
          color: #000000 !important;
          font-size: 10.8px;
          font-weight: 700;
        }
        /* Student info rows */
        .hs-mid-name-row td {
          height: 7.4mm;
          padding: 0.6mm 1.1mm !important;
          line-height: 1.2;
        }
        .hs-mid-name-label {
          text-align: center;
          font-size: 10.4px;
          font-weight: 700;
          white-space: nowrap;
        }
        .hs-mid-name-value {
          text-align: left;
          padding-left: 1.6mm !important;
          font-size: 10.8px;
          font-weight: 700;
        }
        .hs-mid-gr-row td {
          height: 12.5mm;
          padding: 0.7mm 0.8mm !important;
          text-align: center;
          font-size: 10.6px;
          font-weight: 700;
          line-height: 1.35;
        }
        .hs-mid-stack span {
          display: block;
          font-weight: 700;
        }
        .hs-mid-stack b {
          display: block;
          font-weight: 700;
          margin-top: 0.5mm;
        }
        .hs-mid-meta-row td {
          height: 6.6mm;
          padding: 0.5mm 0.6mm !important;
          text-align: center;
          font-size: 10.4px;
          font-weight: 700;
          line-height: 1.15;
          white-space: nowrap;
        }
        /* Blank separator bands */
        .hs-mid-gap-band {
          height: 3.6mm;
          padding: 0 !important;
        }
        .hs-mid-gap-thin {
          height: 2.2mm;
          padding: 0 !important;
        }
        /* Marks table */
        .hs-mid-th-row th {
          height: 6.6mm;
          padding: 0.5mm 0.7mm !important;
          text-align: center;
          font-size: 10.8px;
          font-weight: 700;
          line-height: 1.15;
        }
        .hs-mid-mark-row td {
          height: 6.4mm;
          padding: 0.45mm 0.8mm !important;
          line-height: 1.15;
        }
        .hs-mid-dense .hs-mid-mark-row td {
          height: 5.6mm;
        }
        .hs-mid-dense .hs-mid-gap-band {
          height: 2.8mm;
        }
        .hs-mid-sub {
          text-align: left;
          padding-left: 1.6mm !important;
          font-size: 10.6px;
          font-weight: 600;
        }
        .hs-mid-num {
          text-align: center;
          font-size: 10.8px;
          font-weight: 600;
        }
        .hs-mid-total-row td {
          height: 6.6mm;
          padding: 0.45mm 0.8mm !important;
          text-align: center;
          font-size: 10.8px;
          font-weight: 700;
          line-height: 1.15;
        }
        /* Result + Rank — one outer cell (clean borders), internal 50/50 split */
        .hs-mid-result-row td,
        .hs-mid-res-bar {
          height: 6.6mm;
          padding: 0 !important;
          text-align: left;
          font-size: 10.4px;
          font-weight: 700;
          line-height: 1.15;
          white-space: nowrap;
        }
        .hs-mid-res-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          width: 100%;
          height: 100%;
          min-height: 6.6mm;
          align-items: stretch;
        }
        .hs-mid-res-left,
        .hs-mid-res-right {
          display: flex;
          align-items: center;
          gap: 1.6mm;
          padding: 0.55mm 2mm;
          box-sizing: border-box;
          min-width: 0;
        }
        .hs-mid-res-right {
          border-left: 1px solid #000;
        }
        .hs-mid-res-label,
        .hs-mid-rank-lbl {
          flex: 0 0 auto;
        }
        .hs-mid-fail {
          color: #7a1212 !important;
        }
        /* મેળવેલ ગુણ below pass (17/50 or 33/100) */
        .hs-mid-fail-mark {
          color: #dc2626 !important;
          font-weight: 800 !important;
        }
        /* Portrait 1-up scaling */
        .hs-mid-portrait .hs-mid-trust-cell { height: 12mm; }
        .hs-mid-portrait .hs-mid-trust { font-size: 17.5px; }
        .hs-mid-portrait .hs-mid-header-cell { height: 34mm; padding: 2.5mm 2mm !important; }
        .hs-mid-portrait .hs-mid-school { font-size: 15.5px; }
        .hs-mid-portrait .hs-mid-index { font-size: 14.5px; margin-top: 1.2mm !important; }
        .hs-mid-portrait .hs-mid-section { font-size: 15.5px; margin-top: 1mm !important; }
        .hs-mid-portrait .hs-mid-exam { font-size: 14.5px; margin-top: 1mm !important; }
        .hs-mid-portrait .hs-mid-name-row td { height: 10.5mm; }
        .hs-mid-portrait .hs-mid-name-label { font-size: 14px; }
        .hs-mid-portrait .hs-mid-name-value { font-size: 14.5px; padding-left: 3mm !important; }
        .hs-mid-portrait .hs-mid-gr-row td { height: 17mm; font-size: 14px; }
        .hs-mid-portrait .hs-mid-meta-row td { height: 9.5mm; font-size: 14px; }
        .hs-mid-portrait .hs-mid-gap-band { height: 6mm; }
        .hs-mid-portrait .hs-mid-gap-thin { height: 3.5mm; }
        .hs-mid-portrait .hs-mid-th-row th { height: 9.5mm; font-size: 14.5px; }
        .hs-mid-portrait .hs-mid-mark-row td { height: 9.5mm; }
        .hs-mid-portrait .hs-mid-sub { font-size: 14px; padding-left: 3mm !important; }
        .hs-mid-portrait .hs-mid-num { font-size: 14px; }
        .hs-mid-portrait .hs-mid-total-row td { height: 9.5mm; font-size: 14.5px; }
        .hs-mid-portrait .hs-mid-result-row td { height: 9.5mm; font-size: 14px; }
        .hs-mid-portrait .hs-mid-res-grid { min-height: 9.5mm; }
        .hs-mid-portrait .hs-mid-res-left,
        .hs-mid-portrait .hs-mid-res-right { padding: 1mm 3.5mm; gap: 2.2mm; }
        .hs-mid-portrait .hs-mid-sign-wrap { min-height: 28mm; }
        .hs-mid-portrait .hs-mid-sign-cell {
          min-height: 28mm;
          padding: 2.5mm 2mm 4mm;
          font-size: 14px;
        }
        @page hs-mid-a4-landscape {
          size: A4 landscape;
          margin: 0;
        }
        @page hs-mid-a4-portrait {
          size: A4 portrait;
          margin: 0;
        }
        @media print {
          .hs-mid-landscape {
            width: 297mm !important;
            margin: 0 !important;
          }
          .hs-mid-portrait {
            width: 210mm !important;
            margin: 0 !important;
          }
          .hs-mid-landscape .hs-mid-page {
            page: hs-mid-a4-landscape;
            width: 297mm !important;
            height: 210mm !important;
            min-height: 210mm !important;
            max-height: 210mm !important;
            margin: 0 !important;
            padding: 15mm 15mm !important;
            column-gap: 22mm !important;
            box-shadow: none !important;
            page-break-after: always;
            break-after: page;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .hs-mid-portrait .hs-mid-page {
            page: hs-mid-a4-portrait;
            width: 210mm !important;
            height: 297mm !important;
            min-height: 297mm !important;
            max-height: 297mm !important;
            margin: 0 !important;
            padding: 12mm 16mm !important;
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
          .hs-mid-trust { color: #1d4ed8 !important; }
          .hs-mid-school { color: #1e3a8a !important; }
          .hs-mid-index { color: #9a4a1c !important; }
          .hs-mid-section,
          .hs-mid-fail { color: #7a1212 !important; }
          .hs-mid-fail-mark { color: #dc2626 !important; }
          .hs-mid-exam { color: #000000 !important; }
          .hs-mid-card-empty { border-color: transparent !important; }
        }
        @page {
          size: ${isLandscape ? "A4 landscape" : "A4 portrait"};
          margin: 0;
        }
      `}</style>
    </div>
  );
}
