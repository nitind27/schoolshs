"use client";

import {
  ANNUAL_RESULT_SUBJECTS,
  formatAcademicYearLabel,
} from "@/lib/results/config";
import type { ResultCardData } from "@/components/results/annual-result-card";
import { studentFullNameGu } from "@/lib/student-names";
import { toLatinDigits } from "@/lib/digits";
import { ResultVerifyQr } from "@/components/results/result-verify-qr";

const INK = "#a82468";
const SCHOOL_NAME_GU = "સાર્વજનિક હાઇસ્કૂલ ફોર્ટ-સોનગઢ, જી. તાપી";
const SECTION_NAME_GU = "માધ્યમિક વિભાગ";

function toGuDigits(n: number | string | null | undefined): string {
  return toLatinDigits(n);
}

function subjectLabel(name: string): string {
  const normalized = name.trim().toLowerCase();
  const configured = ANNUAL_RESULT_SUBJECTS.find(
    (subject) =>
      subject.name.toLowerCase() === normalized ||
      subject.nameEn.toLowerCase() === normalized,
  );
  return configured?.name || name;
}

/**
 * વિજ્ઞાન અને વિજ્ઞાન અને ટેક્નોલોજી ek hi subject hai — jahan sirf વિજ્ઞાન
 * dikhe wahan full naam "વિજ્ઞાન અને ટેક્નોલોજી" rakho (duplicate row merge).
 * ચિત્રકલા jahan dikhe wahan ચિત્રકામ rakho.
 * (સામાજિક વિજ્ઞાન ko haath mat lagao — woh alag subject hai.)
 */
function canonicalSubjectLabel(name: string): string {
  const compact = name.trim().replace(/\s+/g, " ");
  const lower = compact.toLowerCase();
  if (
    compact === "સામાજિક વિજ્ઞાન" ||
    compact === "સામાજીક વિજ્ઞાન" ||
    lower === "social science" ||
    lower === "ss"
  ) {
    return "સામાજિક વિજ્ઞાન";
  }
  if (
    compact === "વિજ્ઞાન" ||
    compact === "વિજ્ઞાન અને ટેક્નોલોજી" ||
    lower === "science" ||
    lower === "science and technology" ||
    lower === "sci"
  ) {
    return "વિજ્ઞાન અને ટેક્નોલોજી";
  }
  if (compact.includes("ચિત્રકલા")) {
    return compact.replace(/ચિત્રકલા/g, "ચિત્રકામ");
  }
  if (lower === "drawing" || lower === "art" || lower === "chitra" || lower === "chitrakam") {
    return "ચિત્રકામ";
  }
  return subjectLabel(name);
}

type CardSubject = ResultCardData["subjects"][number];

/** Ek hi canonical subject ki duplicate rows ko ek row me merge (marks wali row jeetegi) */
function mergeCanonicalSubjects(subjects: CardSubject[]): CardSubject[] {
  const byLabel = new Map<string, CardSubject>();
  const order: string[] = [];
  for (const sub of subjects) {
    const label = canonicalSubjectLabel(sub.name);
    const existing = byLabel.get(label);
    if (!existing) {
      byLabel.set(label, { ...sub, name: label });
      order.push(label);
      continue;
    }
    const hasMarks = (s: CardSubject) =>
      s.finalMarks != null || s.marksObtained != null || s.isAbsent;
    const winner = hasMarks(sub) && !hasMarks(existing) ? sub : existing;
    const loser = winner === sub ? existing : sub;
    byLabel.set(label, {
      ...loser,
      ...winner,
      name: label,
      maxMarks: Math.max(Number(winner.maxMarks || 0), Number(loser.maxMarks || 0)),
    });
  }
  return order.map((label) => byLabel.get(label)!);
}

function SongadhSecondaryCard({
  data,
  compact = true,
}: {
  data: ResultCardData;
  compact?: boolean;
}) {
  const st = data.student;
  const rc = data.reportCard;
  const seatDisplay = st.examSeatNumber || rc?.passNumber || st.rollNumber;
  const [yStart, yEnd] = formatAcademicYearLabel(data.exam.academicYear).split(
    " - ",
  );
  const fullName = studentFullNameGu(st);
  const section = st.section || st.schoolClass?.name?.split("-").pop() || "";
  const resultText = rc?.result || "";
  const isPass = resultText.includes("પાસ") && !resultText.includes("નાપાસ");
  const isPromoted = resultText.includes("ઉપર ચઢાવવામાં");
  const isFail = resultText.includes("નાપાસ");

  // વિજ્ઞાન / વિજ્ઞાન અને ટેક્નોલોજી jaise duplicate subjects ek hi row me
  const subjects = mergeCanonicalSubjects(data.subjects);

  const totalMaxMarks = subjects.reduce(
    (total, subject) => total + Number(subject.maxMarks || 0),
    0,
  );

  // પાસ નંબર field ma exam/seat number NAHI — pass thayela vidyarthi no RANK
  const passNo =
    (isPass || isPromoted) && !isFail && rc?.rank != null && Number(rc.rank) > 0
      ? String(rc.rank)
      : "";
  const hasAnyMarks =
    data.totals != null ||
    subjects.some(
      (s) => s.marksObtained != null || s.finalMarks != null || s.isAbsent,
    );

  // Official printed sheet has 10 subject rows + 1 blank row = 11 rows before કુલ માર્ક
  const targetRowCount = Math.max(11, subjects.length);
  const subjectRows: Array<ResultCardData["subjects"][number] | null> = [
    ...subjects,
    ...Array.from(
      { length: Math.max(0, targetRowCount - subjects.length) },
      () => null,
    ),
  ];
  const isDense = targetRowCount > 11;

  return (
    <article className={`ss-ann-card${isDense ? " ss-ann-dense" : ""}`}>
      <header className="ss-ann-header">
        <p className="ss-ann-school">{SCHOOL_NAME_GU}</p>
        <p className="ss-ann-title">
          વાર્ષિક પરીક્ષાનું પરિણામ પત્રક સને ૨૦
          <span className="ss-ann-dot ss-ann-dot-yr">
            {yStart ? <strong>{toGuDigits(yStart)}</strong> : "\u00A0"}
          </span>{" "}
          - ૨૦
          <span className="ss-ann-dot ss-ann-dot-yr">
            {yEnd ? <strong>{toGuDigits(yEnd)}</strong> : "\u00A0"}
          </span>
        </p>
        <p className="ss-ann-section">{SECTION_NAME_GU}</p>
      </header>

      <div className="ss-ann-student">
        <div className="ss-ann-line">
          <span className="ss-ann-lbl">નામ :</span>
          <span className="ss-ann-dot ss-ann-dot-grow">
            {fullName ? <strong>{fullName}</strong> : "\u00A0"}
          </span>
        </div>
        <div className="ss-ann-line ss-ann-line-gap">
          <span className="ss-ann-field">
            <span className="ss-ann-lbl">ધોરણ :</span>
            <span className="ss-ann-dot ss-ann-dot-std">
              {st.standard ? <strong>{toGuDigits(st.standard)}</strong> : "\u00A0"}
            </span>
          </span>
          <span className="ss-ann-field">
            <span className="ss-ann-lbl">વર્ગ :</span>
            <span className="ss-ann-dot ss-ann-dot-div">
              {section ? <strong>{section}</strong> : "\u00A0"}
            </span>
          </span>
          <span className="ss-ann-field ss-ann-field-grow">
            <span className="ss-ann-lbl">પરીક્ષા ક્રમાંક</span>
            <span className="ss-ann-dot ss-ann-dot-grow">
              {seatDisplay ? <strong>{toGuDigits(seatDisplay)}</strong> : "\u00A0"}
            </span>
          </span>
        </div>
        <div className="ss-ann-line ss-ann-line-gap">
          <span className="ss-ann-field ss-ann-field-grow">
            <span className="ss-ann-lbl">જી.આર.નં.</span>
            <span className="ss-ann-dot ss-ann-dot-grow">
              {st.grNumber ? <strong>{toGuDigits(st.grNumber)}</strong> : "\u00A0"}
            </span>
          </span>
        </div>
      </div>

      <table className="ss-ann-table">
        <colgroup>
          <col style={{ width: "30%" }} />
          <col style={{ width: "11%" }} />
          <col style={{ width: "13%" }} />
          <col style={{ width: "11.5%" }} />
          <col style={{ width: "11%" }} />
          <col style={{ width: "13%" }} />
          <col style={{ width: "10.5%" }} />
        </colgroup>
        <thead>
          <tr>
            <th>વિષય</th>
            <th>
              કુલ
              <br />
              ગુણ
            </th>
            <th>
              મેળવેલ
              <br />
              ગુણ
            </th>
            <th>
              સિધ્ધિ
              <br />
              ગુણ
            </th>
            <th>
              કૃપા
              <br />
              ગુણ
            </th>
            <th>
              કુલ
              <br />
              ગુણ
            </th>
            <th>રેન્ક</th>
          </tr>
        </thead>
        <tbody>
          {subjectRows.map((sub, i) => {
            const isGrade =
              Boolean(sub) &&
              Number(sub?.maxMarks || 0) <= 0 &&
              !/કોમ્પ્યુટર|કમ્પ્યુટર|computer/i.test(String(sub?.name || ""));
            const gradeLetter = String(sub?.letterGrade || sub?.grade || "").trim();
            return (
            <tr className="ss-ann-row" key={i}>
              <td className="ss-ann-sub">
                {sub ? canonicalSubjectLabel(sub.name) : ""}
              </td>
              <td>
                {sub && !isGrade && sub.maxMarks > 0
                  ? toGuDigits(sub.maxMarks)
                  : ""}
              </td>
              <td className="ss-ann-val">
                {sub?.isAbsent
                  ? "AB"
                  : isGrade
                    ? gradeLetter
                    : sub && sub.marksObtained != null
                      ? toGuDigits(sub.marksObtained)
                      : ""}
              </td>
              <td className="ss-ann-val">
                {!isGrade && sub?.achievementMarks
                  ? toGuDigits(sub.achievementMarks)
                  : ""}
              </td>
              <td className="ss-ann-val">
                {!isGrade && sub?.graceMarks ? toGuDigits(sub.graceMarks) : ""}
              </td>
              <td className="ss-ann-val ss-ann-bold">
                {sub?.isAbsent
                  ? "AB"
                  : isGrade
                    ? gradeLetter
                    : sub?.finalMarks != null
                      ? toGuDigits(sub.finalMarks)
                      : ""}
              </td>
              <td />
            </tr>
            );
          })}
          <tr className="ss-ann-total">
            <td className="ss-ann-total-lbl">કુલ માર્ક</td>
            <td className="ss-ann-bold">
              {totalMaxMarks > 0 ? toGuDigits(totalMaxMarks) : ""}
            </td>
            <td className="ss-ann-val ss-ann-bold">
              {hasAnyMarks && data.totals?.totalObtained != null
                ? toGuDigits(data.totals.totalObtained)
                : ""}
            </td>
            <td className="ss-ann-val">
              {hasAnyMarks && data.totals?.totalAchievement
                ? toGuDigits(data.totals.totalAchievement)
                : ""}
            </td>
            <td className="ss-ann-val">
              {hasAnyMarks && data.totals?.totalGrace
                ? toGuDigits(data.totals.totalGrace)
                : ""}
            </td>
            <td className="ss-ann-val ss-ann-bold">
              {hasAnyMarks &&
              (data.totals?.totalFinal != null || rc?.totalMarks != null)
                ? toGuDigits(data.totals?.totalFinal ?? rc?.totalMarks)
                : ""}
            </td>
            <td className="ss-ann-val ss-ann-bold">
              {hasAnyMarks && (isPass || isPromoted) && !isFail && rc?.rank != null && Number(rc.rank) > 0
                ? toGuDigits(rc.rank)
                : ""}
            </td>
          </tr>
        </tbody>
      </table>

      <footer className="ss-ann-footer">
        <div className="ss-ann-footer-top">
          <div className="ss-ann-footer-meta">
            <div className="ss-ann-line ss-ann-pass-line">
              <span className="ss-ann-lbl">પાસ નંબર</span>
              <span className="ss-ann-dot ss-ann-dot-pass">
                {passNo ? <strong>{toGuDigits(passNo)}</strong> : "\u00A0"}
              </span>
            </div>
            <div className="ss-ann-line ss-ann-att-line">
              <span className="ss-ann-lbl">વર્ષ દરમ્યાન</span>
              <span className="ss-ann-dot ss-ann-dot-att">
                {rc?.attendanceTotal != null
                  ? <strong>{toGuDigits(rc.attendanceTotal)}</strong>
                  : "\u00A0"}
              </span>
              <span className="ss-ann-lbl">દિવસમાંથી</span>
              <span className="ss-ann-dot ss-ann-dot-att">
                {rc?.attendancePresent != null
                  ? <strong>{toGuDigits(rc.attendancePresent)}</strong>
                  : "\u00A0"}
              </span>
              <span className="ss-ann-lbl">દિવસ હાજર</span>
            </div>
          </div>
          {data.verifyToken ? (
            <ResultVerifyQr
              token={data.verifyToken}
              sizeMm={compact ? 16.5 : 23}
              color={INK}
              showCaption={true}
              caption="ચકાસણી QR"
              subCaption={compact ? undefined : "Google Lens Scan"}
              layout={compact ? "vertical" : "horizontal"}
            />
          ) : null}
        </div>
        <div className="ss-ann-result">
          <span>પરિણામ : </span>
          <span className={isPass && !isPromoted ? "ss-ann-res-active" : ""}>
            પાસ થાય છે.
          </span>
          {" / "}
          <span className={isPromoted ? "ss-ann-res-active" : ""}>
            ઉપર ચઢાવવામાં આવે છે.
          </span>
          {" / "}
          <span className={isFail ? "ss-ann-res-active" : ""}>
            નાપાસ થાય છે.
          </span>
        </div>
        {/* Bottom signatures — order: વાલી → વર્ગ શિક્ષક → આચાર્ય */}
        <div className="ss-ann-signs" aria-label="સહી">
          <div className="ss-ann-sign">
            <span className="ss-ann-sign-line" aria-hidden="true" />
            <span className="ss-ann-sign-lbl">વાલીની સહી</span>
          </div>
          <div className="ss-ann-sign">
            <span className="ss-ann-sign-line" aria-hidden="true" />
            <span className="ss-ann-sign-lbl">વર્ગ શિક્ષકની સહી</span>
          </div>
          <div className="ss-ann-sign">
            <span className="ss-ann-sign-line" aria-hidden="true" />
            <span className="ss-ann-sign-lbl">આચાર્યશ્રીની સહી</span>
          </div>
        </div>
      </footer>
    </article>
  );
}

export function SongadhSecondaryAnnualCards({
  cards,
  orientation = "landscape",
}: {
  cards: ResultCardData[];
  orientation?: "portrait" | "landscape";
}) {
  const isLandscape = orientation !== "portrait";
  const perPage = isLandscape ? 3 : 1;

  const pages: ResultCardData[][] = [];
  for (let i = 0; i < cards.length; i += perPage) {
    pages.push(cards.slice(i, i + perPage));
  }
  if (pages.length === 0) pages.push([]);

  return (
    <div
      className={`ss-ann-pages ${isLandscape ? "ss-ann-landscape" : "ss-ann-portrait"}`}
    >
      {pages.map((pageCards, pageIndex) => {
        const slots: Array<ResultCardData | null> = isLandscape
          ? [pageCards[0] || null, pageCards[1] || null, pageCards[2] || null]
          : [pageCards[0] || null];
        return (
          <section className="ss-ann-page" key={`ss-ann-page-${pageIndex}`}>
            {slots.map((card, slotIndex) => (
              <div
                className="ss-ann-slot"
                key={`ss-ann-slot-${pageIndex}-${slotIndex}`}
              >
                {isLandscape && slotIndex > 0 && (card || slots[slotIndex - 1]) ? (
                  <div className="ss-ann-cut-guide" aria-hidden="true" />
                ) : null}
                {card ? (
                  <SongadhSecondaryCard data={card} compact={isLandscape} />
                ) : (
                  <div className="ss-ann-card ss-ann-card-empty" />
                )}
              </div>
            ))}
          </section>
        );
      })}

      <style jsx global>{`
        /* A4 Landscape 3-up Songadh Std 9–10 — polished physical card */
        .ss-ann-pages {
          font-family: "Noto Sans Gujarati", "Nirmala UI", "Shruti", "Gujarati Sangam MN", sans-serif;
          color: ${INK};
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .ss-ann-landscape {
          width: 297mm;
          margin: 0 auto;
        }
        .ss-ann-portrait {
          width: 210mm;
          margin: 0 auto;
        }
        .ss-ann-landscape .ss-ann-page {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          column-gap: 10mm;
          align-items: stretch;
          width: 297mm;
          height: 210mm;
          margin: 0 auto 12px;
          padding: 10mm 10mm;
          overflow: hidden;
          background: linear-gradient(180deg, #fffafc 0%, #ffffff 28%);
          box-sizing: border-box;
          box-shadow: 0 4px 18px rgba(15, 23, 42, 0.12);
        }
        .ss-ann-portrait .ss-ann-page {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          width: 210mm;
          height: 297mm;
          margin: 0 auto 12px;
          padding: 12mm 16mm;
          overflow: hidden;
          background: linear-gradient(180deg, #fffafc 0%, #ffffff 22%);
          box-sizing: border-box;
          box-shadow: 0 4px 18px rgba(15, 23, 42, 0.12);
        }
        .ss-ann-landscape .ss-ann-page:last-child,
        .ss-ann-portrait .ss-ann-page:last-child {
          margin-bottom: 0;
        }
        .ss-ann-slot {
          position: relative;
          display: flex;
          min-width: 0;
          height: 100%;
          box-sizing: border-box;
        }
        .ss-ann-cut-guide {
          position: absolute;
          left: -5mm;
          top: 0;
          bottom: 0;
          width: 0;
          border-left: 1px dashed #d4a0b8;
          pointer-events: none;
        }
        .ss-ann-card {
          display: flex;
          flex-direction: column;
          flex: 1 1 auto;
          min-width: 0;
          width: 100%;
          height: 100%;
          border: 1.5px solid ${INK};
          background: #fff;
          color: ${INK};
          box-sizing: border-box;
          overflow: hidden;
          overflow-wrap: normal;
          word-break: normal;
          box-shadow: inset 0 0 0 0.35mm rgba(168, 36, 104, 0.08);
        }
        .ss-ann-card-empty {
          border-style: dashed;
          border-color: #cbd5e1;
          background: transparent;
          box-shadow: none;
        }
        .ss-ann-header {
          flex: 0 0 auto;
          padding: 2.2mm 2mm 1.6mm;
          text-align: center;
          background: linear-gradient(180deg, #fff5f9 0%, #ffffff 100%);
          border-bottom: 0.7px solid rgba(168, 36, 104, 0.28);
        }
        .ss-ann-header p {
          margin: 0;
          color: ${INK};
          overflow-wrap: normal;
          word-break: normal;
        }
        .ss-ann-school {
          font-size: 13.8px;
          font-weight: 800;
          line-height: 1.2;
          letter-spacing: 0.01em;
          white-space: nowrap;
        }
        .ss-ann-title {
          margin-top: 0.85mm !important;
          font-size: 10.6px;
          font-weight: 700;
          line-height: 1.28;
        }
        .ss-ann-section {
          margin-top: 0.75mm !important;
          font-size: 12.6px;
          font-weight: 800;
          line-height: 1.18;
          letter-spacing: 0.02em;
        }
        .ss-ann-dot-yr {
          min-width: 6.2mm;
          margin: 0 0.5mm;
          text-align: center;
        }
        .ss-ann-student {
          flex: 0 0 auto;
          padding: 1.7mm 2.4mm 1.7mm;
          font-size: 10.4px;
          font-weight: 600;
          line-height: 1.4;
          color: ${INK};
        }
        .ss-ann-line {
          display: flex;
          align-items: flex-end;
          gap: 1.2mm;
          margin-bottom: 1.15mm;
          white-space: nowrap;
        }
        .ss-ann-line:last-child {
          margin-bottom: 0;
        }
        .ss-ann-line-gap {
          gap: 2.2mm;
        }
        .ss-ann-field {
          display: flex;
          align-items: flex-end;
          gap: 1mm;
          min-width: 0;
        }
        .ss-ann-field-grow {
          flex: 1 1 auto;
        }
        .ss-ann-field-gr {
          flex: 0 0 43%;
        }
        .ss-ann-lbl {
          flex: 0 0 auto;
        }
        .ss-ann-dot {
          display: inline-block;
          border-bottom: 1.15px dotted ${INK};
          padding: 0 1mm 0.3mm;
          line-height: 1.15;
          text-align: center;
          vertical-align: bottom;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .ss-ann-dot strong {
          color: #111827;
          font-weight: 700;
        }
        .ss-ann-dot-grow {
          flex: 1 1 auto;
          min-width: 6mm;
          text-align: left;
          padding-left: 1.5mm;
        }
        .ss-ann-dot-std {
          min-width: 7.5mm;
        }
        .ss-ann-dot-div {
          min-width: 7mm;
        }
        .ss-ann-table {
          flex: 0 0 auto;
          width: 100%;
          border-collapse: collapse;
          border-spacing: 0;
          table-layout: fixed;
        }
        .ss-ann-table th,
        .ss-ann-table td {
          border: 1px solid ${INK};
          text-align: center;
          vertical-align: middle;
          padding: 0.35mm 0.45mm;
          color: ${INK};
          box-sizing: border-box;
        }
        .ss-ann-table th:first-child,
        .ss-ann-table td:first-child {
          border-left: 0;
        }
        .ss-ann-table th:last-child,
        .ss-ann-table td:last-child {
          border-right: 0;
        }
        .ss-ann-table thead th {
          height: 9.2mm;
          font-size: 9.4px;
          font-weight: 800;
          line-height: 1.12;
          background: linear-gradient(180deg, #fce7f1 0%, #fff7fb 100%);
          letter-spacing: 0.01em;
        }
        .ss-ann-row td {
          height: 7.4mm;
          font-size: 10.4px;
          line-height: 1.1;
        }
        .ss-ann-row:nth-child(even) td {
          background: rgba(168, 36, 104, 0.028);
        }
        .ss-ann-dense .ss-ann-row td {
          height: 6.5mm;
        }
        .ss-ann-sub {
          text-align: left !important;
          padding-left: 1.9mm !important;
          font-size: 10.4px !important;
          font-weight: 600;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .ss-ann-val {
          color: #111827 !important;
          font-weight: 600;
        }
        .ss-ann-bold {
          font-weight: 800 !important;
        }
        .ss-ann-total td {
          height: 8.2mm;
          font-size: 10.6px;
          font-weight: 800;
          background: #fff0f6 !important;
          border-top-width: 1.4px;
        }
        .ss-ann-total-lbl {
          text-align: center !important;
          font-weight: 800;
          letter-spacing: 0.02em;
        }
        .ss-ann-footer {
          flex: 1 1 auto;
          display: flex;
          flex-direction: column;
          justify-content: flex-start;
          gap: 0;
          min-height: 0;
          padding: 2mm 2.4mm 2.2mm;
          font-size: 10.4px;
          font-weight: 600;
          line-height: 1.4;
          color: ${INK};
          background: linear-gradient(180deg, #ffffff 0%, #fff8fb 100%);
        }
        .ss-ann-footer-top {
          flex: 0 0 auto;
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 2.5mm;
          padding-bottom: 1.4mm;
        }
        .ss-ann-footer-meta {
          flex: 1 1 auto;
          min-width: 0;
          display: flex;
          flex-direction: column;
          justify-content: center;
          gap: 1.4mm;
          padding-top: 0.6mm;
        }
        .ss-ann-pass-line {
          margin-bottom: 0;
        }
        .ss-ann-dot-pass {
          width: 36mm;
        }
        .ss-ann-att-line {
          gap: 1.2mm;
          margin-bottom: 0;
        }
        .ss-ann-dot-att {
          flex: 1 1 0;
          min-width: 8mm;
        }
        .ss-ann-result {
          flex: 0 0 auto;
          margin: 0;
          padding: 1.5mm 0 1.5mm;
          border-top: 0.7px dashed rgba(168, 36, 104, 0.35);
          border-bottom: 0.7px dashed rgba(168, 36, 104, 0.28);
          font-size: 9.2px;
          line-height: 1.35;
          white-space: nowrap;
        }
        .ss-ann-res-active {
          color: #111827;
          font-weight: 800;
          text-decoration: underline;
          text-decoration-thickness: 1.2px;
          text-underline-offset: 2px;
          background: #fce7f1;
          padding: 0.2mm 1.2mm;
          border-radius: 1.5px;
          box-decoration-break: clone;
        }
        /* Signatures fill remaining footer height — room to sign */
        .ss-ann-signs {
          flex: 1 1 auto;
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          column-gap: 3mm;
          align-items: stretch;
          min-height: 11mm;
          margin: 0;
          padding: 1.8mm 0 0;
          border-top: 0;
        }
        .ss-ann-sign {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: flex-end;
          min-width: 0;
          min-height: 0;
          gap: 1.2mm;
        }
        .ss-ann-sign-line {
          display: block;
          width: 100%;
          flex: 1 1 auto;
          min-height: 8mm;
          border-bottom: 1.15px dotted ${INK};
          box-sizing: border-box;
        }
        .ss-ann-sign-lbl {
          flex: 0 0 auto;
          font-size: 8.8px;
          font-weight: 700;
          line-height: 1.15;
          text-align: center;
          white-space: nowrap;
          letter-spacing: 0.01em;
          padding-bottom: 0.2mm;
        }
        .ss-ann-portrait .ss-ann-header { padding: 4.5mm 4mm 3.2mm; }
        .ss-ann-portrait .ss-ann-school { font-size: 22px; }
        .ss-ann-portrait .ss-ann-title { font-size: 15px; margin-top: 1.6mm !important; }
        .ss-ann-portrait .ss-ann-section { font-size: 17.5px; margin-top: 1.2mm !important; }
        .ss-ann-portrait .ss-ann-dot-yr { min-width: 10mm; }
        .ss-ann-portrait .ss-ann-student { padding: 3mm 5mm 3.2mm; font-size: 14px; }
        .ss-ann-portrait .ss-ann-line { margin-bottom: 2.1mm; }
        .ss-ann-portrait .ss-ann-dot-std { min-width: 14mm; }
        .ss-ann-portrait .ss-ann-dot-div { min-width: 14mm; }
        .ss-ann-portrait .ss-ann-table thead th { height: 14mm; font-size: 13px; }
        .ss-ann-portrait .ss-ann-row td { height: 11mm; font-size: 14px; }
        .ss-ann-portrait .ss-ann-sub { font-size: 13.5px !important; padding-left: 4mm !important; }
        .ss-ann-portrait .ss-ann-total td { height: 12mm; font-size: 14.5px; }
        .ss-ann-portrait .ss-ann-footer { padding: 4mm 5mm 5mm; font-size: 14px; }
        .ss-ann-portrait .ss-ann-footer-top { gap: 4mm; padding-bottom: 2.5mm; }
        .ss-ann-portrait .ss-ann-footer-meta { gap: 2.2mm; padding-top: 1mm; }
        .ss-ann-portrait .ss-ann-dot-pass { width: 54mm; }
        .ss-ann-portrait .ss-ann-result {
          font-size: 13.5px;
          padding: 2.4mm 0;
        }
        .ss-ann-portrait .ss-ann-signs {
          column-gap: 6mm;
          min-height: 22mm;
          padding-top: 3mm;
        }
        .ss-ann-portrait .ss-ann-sign { gap: 2mm; }
        .ss-ann-portrait .ss-ann-sign-line { min-height: 16mm; }
        .ss-ann-portrait .ss-ann-sign-lbl { font-size: 13.5px; }
        @page ss-ann-a4-landscape {
          size: A4 landscape;
          margin: 0;
        }
        @page ss-ann-a4-portrait {
          size: A4 portrait;
          margin: 0;
        }
        @media print {
          .ss-ann-landscape {
            width: 297mm !important;
            margin: 0 !important;
          }
          .ss-ann-portrait {
            width: 210mm !important;
            margin: 0 !important;
          }
          .ss-ann-landscape .ss-ann-page {
            page: ss-ann-a4-landscape;
            width: 297mm !important;
            height: 210mm !important;
            min-height: 210mm !important;
            max-height: 210mm !important;
            margin: 0 !important;
            padding: 10mm 10mm !important;
            column-gap: 10mm !important;
            box-shadow: none !important;
            page-break-after: always;
            break-after: page;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .ss-ann-portrait .ss-ann-page {
            page: ss-ann-a4-portrait;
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
          .ss-ann-page:last-child {
            page-break-after: auto;
            break-after: auto;
          }
          .ss-ann-slot,
          .ss-ann-card {
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .ss-ann-card-empty {
            border-color: transparent !important;
          }
        }
      `}</style>
    </div>
  );
}
