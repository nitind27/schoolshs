"use client";

import type { ReactNode } from "react";
import { studentFullNameGu } from "@/lib/student-names";
import type { ResultCardData } from "@/components/results/annual-result-card";
import {
  PRAGATI_GRADE_BANDS,
  PRAGATI_SCHOOL_BRAND,
  PRAGATI_SUBJECT_ROW_TARGET,
  buildPragatiSubjectRows,
  combineTheoryInternal,
  isPragatiBalvatikaStandard,
  isUpperPrimary404Standard,
  padPragatiSubjectRows,
  pragatiResultLabel,
  pragatiSessionTotals,
  sumPragatiColumn,
  sumPragatiSplitColumn,
  upperPrimaryAbhyasLabel,
  upperPrimaryVartanukLabel,
  type PragatiColumnTotals,
  type PragatiExamTermScope,
  type PragatiSubjectInput,
  type PragatiSubjectRow,
} from "@/lib/results/pragati-patrak";
import { toLatinDigits } from "@/lib/digits";
import { ResultVerifyQr } from "@/components/results/result-verify-qr";
import "./songadh-pragati-patrak.css";

export type PragatiPatrakCardData = ResultCardData & {
  subjects: Array<
    ResultCardData["subjects"][number] & {
      first?: number | null;
      second?: number | null;
      theory1?: number | null;
      internal1?: number | null;
      theory2?: number | null;
      internal2?: number | null;
      absent1?: boolean;
      absent2?: boolean;
      letterGrade?: string | null;
    }
  >;
  schoolCode?: string;
  examTerm?: PragatiExamTermScope;
  brand?: {
    trustGu?: string;
    nameGu?: string;
    sectionGu?: string;
    diseCode?: string;
    logoPath?: string | null;
  };
};

function toGuDigits(n: number | string | null | undefined): string {
  return toLatinDigits(n);
}

function dashOr(val: number | string | null | undefined, applicable: boolean) {
  if (!applicable) return "—";
  if (val == null || val === "") return "";
  return toGuDigits(val);
}

function markOnly(marks: number | null, applicable: boolean) {
  if (!applicable) return "—";
  if (marks == null) return "";
  return toGuDigits(marks);
}

function gradeOnly(grade: string, applicable: boolean) {
  if (!applicable) return "—";
  return grade || "";
}

function fmtPct(pct: number | null) {
  if (pct == null) return "";
  const rounded = Math.round(pct * 100) / 100;
  return toGuDigits(rounded % 1 === 0 ? String(Math.round(rounded)) : rounded.toFixed(2));
}

function Blank({ w = 80 }: { w?: number }) {
  return <span className="pp-blank" style={{ minWidth: w }} />;
}

function ValueOrBlank({
  value,
  w = 80,
}: {
  value?: ReactNode;
  w?: number;
}) {
  if (value == null || value === "") return <Blank w={w} />;
  return (
    <span className="pp-fill pp-dyn" style={{ minWidth: w }}>
      {value}
    </span>
  );
}

function GradeLegend() {
  return (
    <div className="pp-legend">
      <div className="pp-legend-title">પ્રગતિ મૂલ્યાંકન</div>
      <table>
        <tbody>
          {PRAGATI_GRADE_BANDS.map((b) => (
            <tr key={b.grade}>
              <td className="pp-legend-g">{b.grade}</td>
              <td className="pp-legend-colon">:</td>
              <td className="pp-legend-label">{b.label}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Official school crest given for the result card */
function SongadhSeal() {
  return (
    <img
      className="pp-seal"
      src="/logo/school-logo.png"
      alt=""
    />
  );
}

function RemarksBlock({
  title,
  result,
  grade,
  attendancePresent,
  attendanceTotal,
  showResultDate = true,
  upperPrimaryGradeWords = false,
}: {
  title?: string;
  result: string;
  grade: string;
  attendancePresent?: number | null;
  attendanceTotal?: number | null;
  showResultDate?: boolean;
  /** 24261004403 / 04404 — dotted line pe grade-wise અભ્યાસ / વર્તણુંક msg */
  upperPrimaryGradeWords?: boolean;
}) {
  const passFail =
    result === "પાસ" || result === "નાપાસ" ? result : result || "";
  // Original layout: label + dotted line; fill msg from grade (A→ઉત્તમ …)
  const abhyas = upperPrimaryGradeWords ? upperPrimaryAbhyasLabel(grade) : "";
  const vartanuk = upperPrimaryGradeWords ? upperPrimaryVartanukLabel(grade) : "";

  return (
    <div className="pp-remarks-section">
      {title ? <div className="pp-remarks-head">{title}</div> : null}
      <div className="pp-remarks-block">
        <div className="pp-rm-fields">
          <div className="pp-rm-line">
            <span className="pp-rm-fixed">પાસ / નાપાસ થાય છે.</span>
            {passFail ? (
              <strong
                className={`pp-rm-val pp-dyn${
                  passFail === "પાસ"
                    ? " pp-dyn--pass"
                    : passFail === "નાપાસ"
                      ? " pp-dyn--fail"
                      : ""
                }`}
              >
                {passFail}
              </strong>
            ) : null}
          </div>

          <div className="pp-rm-line">
            <span>સરેરાશ ગ્રેડ</span>
            <span className="pp-rm-dots">
              {grade ? <strong className="pp-dyn">{grade}</strong> : null}
            </span>
          </div>

          <div className="pp-rm-line">
            <span>અભ્યાસ</span>
            <span className="pp-rm-dots">
              {abhyas ? <strong className="pp-dyn">{abhyas}</strong> : null}
            </span>
          </div>

          <div className="pp-rm-line">
            <span>વર્તણુંક</span>
            <span className="pp-rm-dots">
              {vartanuk ? <strong className="pp-dyn">{vartanuk}</strong> : null}
            </span>
          </div>

          <div className="pp-rm-line pp-rm-attend">
            <span>હાજરી કુલ</span>
            <span className="pp-rm-dots pp-rm-dots-sm">
              {attendanceTotal != null ? (
                <strong className="pp-dyn">{toGuDigits(attendanceTotal)}</strong>
              ) : null}
            </span>
            <span>માંથી</span>
          </div>

          <div className="pp-rm-line pp-rm-attend">
            <span className="pp-rm-dots pp-rm-dots-sm">
              {attendancePresent != null ? (
                <strong className="pp-dyn">{toGuDigits(attendancePresent)}</strong>
              ) : null}
            </span>
            <span>હાજર દિવસ</span>
          </div>

          {showResultDate ? (
            <div className="pp-rm-line">
              <span>પરિણામ તારીખ :-</span>
              <span className="pp-rm-dots" />
            </div>
          ) : null}
        </div>

        <div className="pp-rm-signs">
          <div className="pp-rm-sign">
            <span className="pp-rm-fixed">વર્ગ શિક્ષક :-</span>
            <span className="pp-rm-dots pp-rm-dots--solid" />
          </div>
          <div className="pp-rm-sign">
            <span className="pp-rm-fixed">આચાર્ય :-</span>
            <span className="pp-rm-dots pp-rm-dots--solid" />
          </div>
          <div className="pp-rm-sign">
            <span className="pp-rm-fixed">વાલી :-</span>
            <span className="pp-rm-dots pp-rm-dots--solid" />
          </div>
        </div>
      </div>
    </div>
  );
}

function TermHeadings({ split }: { split?: boolean }) {
  if (split) {
    return (
      <>
        <th className="pp-th-max">
          લેખિત
          <br />
          80
        </th>
        <th className="pp-th-max">
          આંતરિક
          <br />
          20
        </th>
        <th className="pp-th-obt">
          કુલ
          <br />
          100
        </th>
        <th className="pp-th-grd">ગ્રેડ</th>
      </>
    );
  }
  return (
    <>
      <th className="pp-th-max">
        કુલ
        <br />
        ગુણ
      </th>
      <th colSpan={2} className="pp-th-obt">
        મેળવેલ ગુણ - ગ્રેડ
      </th>
    </>
  );
}

function SplitMarkCells({
  applies,
  theory,
  internal,
  total,
  grade,
  absent = false,
}: {
  applies: boolean;
  theory: number | null;
  internal: number | null;
  total: number | null;
  grade: string;
  absent?: boolean;
}) {
  if (applies && absent) {
    return (
      <>
        <td className="pp-cell-obt">AB</td>
        <td className="pp-cell-obt">AB</td>
        <td className="pp-cell-obt pp-cell-total">AB</td>
        <td className="pp-cell-grd">AB</td>
      </>
    );
  }
  return (
    <>
      <td className="pp-cell-obt">{markOnly(theory, applies)}</td>
      <td className="pp-cell-obt">{markOnly(internal, applies)}</td>
      <td className="pp-cell-obt pp-cell-total">{markOnly(total, applies)}</td>
      <td className="pp-cell-grd">{gradeOnly(grade, applies)}</td>
    </>
  );
}

function MarksTable({
  rows,
  splitScheme,
  totals,
}: {
  rows: PragatiSubjectRow[];
  splitScheme?: boolean;
  totals?: {
    t1: PragatiColumnTotals;
    t2: PragatiColumnTotals;
    ty: PragatiColumnTotals;
  };
}) {
  const t1 = totals?.t1 ?? (splitScheme ? sumPragatiSplitColumn(rows, "sem1") : sumPragatiColumn(rows, "sem1"));
  const t2 = totals?.t2 ?? (splitScheme ? sumPragatiSplitColumn(rows, "sem2") : sumPragatiColumn(rows, "sem2"));
  const ty = totals?.ty ?? (splitScheme ? sumPragatiSplitColumn(rows, "annual") : sumPragatiColumn(rows, "annual"));
  const span = splitScheme ? 4 : 3;

  return (
    <table className={`pp-table${splitScheme ? " pp-table--split" : ""}`}>
      {!splitScheme ? (
        <colgroup>
          <col className="pp-col-subject" />
          <col className="pp-col-max" />
          <col className="pp-col-obt" />
          <col className="pp-col-grd" />
          <col className="pp-col-max" />
          <col className="pp-col-obt" />
          <col className="pp-col-grd" />
          <col className="pp-col-max" />
          <col className="pp-col-obt" />
          <col className="pp-col-grd" />
        </colgroup>
      ) : null}
      <thead>
        <tr>
          <th className="pp-col-detail">વિગત</th>
          <th colSpan={span}>
            પ્રથમ સત્ર
            {splitScheme ? <span className="pp-scheme">લેખિત 80 + આંતરિક 20 = 100</span> : null}
          </th>
          <th colSpan={span}>
            દ્વિતીય સત્ર
            {splitScheme ? <span className="pp-scheme">લેખિત 80 + આંતરિક 20 = 100</span> : null}
          </th>
          <th colSpan={span}>
            વર્ષાન્તે
            {splitScheme ? (
              <span className="pp-scheme">લેખિત 160 + આંતરિક 40 = 200</span>
            ) : null}
          </th>
        </tr>
        <tr>
          <th className="pp-col-detail">વિષય</th>
          <TermHeadings split={splitScheme} />
          <TermHeadings split={splitScheme} />
          {splitScheme ? (
            <>
              <th className="pp-th-max">
                લેખિત
                <br />
                160
              </th>
              <th className="pp-th-max">
                આંતરિક
                <br />
                40
              </th>
              <th className="pp-th-obt">
                કુલ
                <br />
                200
              </th>
              <th className="pp-th-grd">ગ્રેડ</th>
            </>
          ) : (
            <TermHeadings />
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const s1 = r.sem1Max != null;
          const s2 = r.sem2Max != null;
          const sy = r.annualMax != null;
          // Spacer rows (pad to 11) — blank cells, keep same grid as 404
          const isSpacer = !String(r.name || "").trim();
          return (
            <tr key={r.key} className={isSpacer ? "pp-row-spacer" : undefined}>
              <td className="pp-left">{r.name}</td>
              {splitScheme ? (
                <>
                  <SplitMarkCells
                    applies={s1}
                    theory={r.sem1Theory}
                    internal={r.sem1Internal}
                    total={r.sem1Obtained}
                    grade={r.sem1Grade}
                    absent={r.sem1Absent}
                  />
                  <SplitMarkCells
                    applies={s2}
                    theory={r.sem2Theory}
                    internal={r.sem2Internal}
                    total={r.sem2Obtained}
                    grade={r.sem2Grade}
                    absent={r.sem2Absent}
                  />
                  <SplitMarkCells
                    applies={sy}
                    theory={r.annualTheory}
                    internal={r.annualInternal}
                    total={r.annualObtained}
                    grade={r.annualGrade}
                  />
                </>
              ) : isSpacer ? (
                <>
                  <td /><td /><td />
                  <td /><td /><td />
                  <td /><td /><td />
                </>
              ) : (
                <>
                  <td>{dashOr(r.sem1Max, s1)}</td>
                  <td className="pp-cell-obt">{r.sem1Absent ? "AB" : markOnly(r.sem1Obtained, s1)}</td>
                  <td className="pp-cell-grd">{r.sem1Absent ? "AB" : gradeOnly(r.sem1Grade, s1)}</td>
                  <td>{dashOr(r.sem2Max, s2)}</td>
                  <td className="pp-cell-obt">{r.sem2Absent ? "AB" : markOnly(r.sem2Obtained, s2)}</td>
                  <td className="pp-cell-grd">{r.sem2Absent ? "AB" : gradeOnly(r.sem2Grade, s2)}</td>
                  <td>{dashOr(r.annualMax, sy)}</td>
                  <td className="pp-cell-obt">{markOnly(r.annualObtained, sy)}</td>
                  <td className="pp-cell-grd">{gradeOnly(r.annualGrade, sy)}</td>
                </>
              )}
            </tr>
          );
        })}
        {splitScheme ? (
          <>
            <tr className="pp-sum">
              <td className="pp-left">મેળવેલ ગુણ</td>
              {(["sem1", "sem2", "annual"] as const).map((which) => {
                const tot = which === "sem1" ? t1 : which === "sem2" ? t2 : ty;
                const split = tot as ReturnType<typeof sumPragatiSplitColumn>;
                const show = tot.percentage != null || tot.obtained;
                return (
                  <td key={which} className="pp-dyn-total" colSpan={4}>
                    {show
                      ? `${toGuDigits(split.paper)} + ${toGuDigits(split.internal)} = ${toGuDigits(tot.obtained)}`
                      : ""}
                  </td>
                );
              })}
            </tr>
            <tr className="pp-sum">
              <td className="pp-left">કુલ ગુણ</td>
              {(["sem1", "sem2", "annual"] as const).map((which) => {
                const tot = which === "sem1" ? t1 : which === "sem2" ? t2 : ty;
                const split = tot as ReturnType<typeof sumPragatiSplitColumn>;
                return (
                  <td key={which} className="pp-dyn-total" colSpan={4}>
                    {tot.max
                      ? `${toGuDigits(split.paperMax)} + ${toGuDigits(split.internalMax)} = ${toGuDigits(tot.max)}`
                      : ""}
                  </td>
                );
              })}
            </tr>
          </>
        ) : (
          <>
            <tr className="pp-sum">
              <td className="pp-left">મેળવેલ ગુણ</td>
              <td className="pp-dyn-total" colSpan={3}>
                {t1.percentage != null || t1.obtained ? toGuDigits(t1.obtained) : ""}
              </td>
              <td className="pp-dyn-total" colSpan={3}>
                {t2.percentage != null || t2.obtained ? toGuDigits(t2.obtained) : ""}
              </td>
              <td className="pp-dyn-total" colSpan={3}>
                {ty.percentage != null || ty.obtained ? toGuDigits(ty.obtained) : ""}
              </td>
            </tr>
            <tr className="pp-sum">
              <td className="pp-left">કુલ ગુણ</td>
              <td className="pp-dyn-total" colSpan={3}>
                {t1.max ? toGuDigits(t1.max) : ""}
              </td>
              <td className="pp-dyn-total" colSpan={3}>
                {t2.max ? toGuDigits(t2.max) : ""}
              </td>
              <td className="pp-dyn-total" colSpan={3}>
                {ty.max ? toGuDigits(ty.max) : ""}
              </td>
            </tr>
          </>
        )}
        <tr className="pp-sum">
          <td className="pp-left">ટકા (%)</td>
          <td className="pp-dyn-total" colSpan={span}>
            {fmtPct(t1.percentage)}
            {t1.grade ? ` (${t1.grade})` : ""}
          </td>
          <td className="pp-dyn-total" colSpan={span}>
            {fmtPct(t2.percentage)}
            {t2.grade ? ` (${t2.grade})` : ""}
          </td>
          <td className="pp-dyn-total" colSpan={span}>
            {fmtPct(ty.percentage)}
            {ty.grade ? ` (${ty.grade})` : ""}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

export function SongadhPragatiPatrakCard({
  data,
  examTerm,
}: {
  data: PragatiPatrakCardData;
  examTerm?: PragatiExamTermScope;
}) {
  const st = data.student as ResultCardData["student"] & {
    dateOfBirth?: string | null;
  };
  const rc = data.reportCard;
  const brand = {
    trustGu: data.brand?.trustGu || PRAGATI_SCHOOL_BRAND.trustGu,
    nameGu: data.brand?.nameGu || PRAGATI_SCHOOL_BRAND.nameGu,
    sectionGu: data.brand?.sectionGu || PRAGATI_SCHOOL_BRAND.sectionGu,
    diseCode: data.brand?.diseCode || data.schoolCode || "",
    logoPath: data.brand?.logoPath ?? PRAGATI_SCHOOL_BRAND.logoPath,
  };

  const schoolCode = String(data.schoolCode || brand.diseCode || "").trim();
  const activeExamTerm: PragatiExamTermScope = examTerm || data.examTerm || "all";
  // 24261004403 + 24261004404: same white card design, out-of-100 columns,
  // dynamic અભ્યાસ / વર્તણુંક (no 80+20 split).
  const sameAsUpperDesign =
    schoolCode === "24261004403" || schoolCode === "24261004404";
  const isBalvatika = isPragatiBalvatikaStandard(st.standard);
  const inputs: PragatiSubjectInput[] = data.subjects.map((s) => {
    const extra = s as {
      first?: number | null;
      second?: number | null;
      letterGrade?: string | null;
      theory1?: number | null;
      theory2?: number | null;
      internal1?: number | null;
      internal2?: number | null;
      absent1?: boolean;
      absent2?: boolean;
    };
    const hasExplicitTerm =
      extra.theory1 != null ||
      extra.internal1 != null ||
      extra.first != null ||
      extra.theory2 != null ||
      extra.internal2 != null ||
      extra.second != null ||
      Boolean(extra.absent1) ||
      Boolean(extra.absent2);
    const obtainedFallback =
      hasExplicitTerm
        ? null
        : s.finalMarks != null && Number(s.finalMarks) > 0
          ? Number(s.finalMarks)
          : s.marksObtained != null && Number(s.marksObtained) > 0
            ? Number(s.marksObtained)
            : null;
    const first =
      combineTheoryInternal(extra.theory1, extra.internal1) ??
      (extra.first != null ? Number(extra.first) : null) ??
      obtainedFallback;
    const second =
      combineTheoryInternal(extra.theory2, extra.internal2) ??
      (extra.second != null ? Number(extra.second) : null);
    return {
      name: s.name,
      code: (s as { code?: string | null }).code ?? null,
      maxMarks: s.maxMarks,
      first,
      second,
      theory1: null,
      theory2: null,
      internal1: null,
      internal2: null,
      absent1: Boolean(extra.absent1),
      absent2: Boolean(extra.absent2),
      obtained: obtainedFallback,
      letterGrade: extra.letterGrade ?? null,
    };
  });

  const builtRows = buildPragatiSubjectRows(inputs, {
    schoolCode,
    standard: st.standard,
    examTerm: activeExamTerm,
  });
  // Keep exam subjects only; pad blank spacer rows so A4 row height stays normal.
  const rows =
    schoolCode === "24261004403" || schoolCode === "24261004404"
      ? padPragatiSubjectRows(builtRows, PRAGATI_SUBJECT_ROW_TARGET)
      : builtRows;
  const upper404 = isUpperPrimary404Standard(schoolCode, st.standard);
  const t1 = pragatiSessionTotals(rows, "sem1", schoolCode, st.standard);
  const t2 = pragatiSessionTotals(rows, "sem2", schoolCode, st.standard);
  const ty = pragatiSessionTotals(rows, "annual", schoolCode, st.standard);

  const sem1Res = activeExamTerm === "sem2" ? "" : t1.result || pragatiResultLabel(t1.percentage);
  const sem1Grade = activeExamTerm === "sem2" ? "" : t1.grade;
  const sem2Res = activeExamTerm === "sem1" ? "" : t2.result || pragatiResultLabel(t2.percentage);
  const sem2Grade = activeExamTerm === "sem1" ? "" : t2.grade;
  const annualRes =
    activeExamTerm !== "all"
      ? ""
      : ty.result ||
        pragatiResultLabel(ty.percentage) ||
        (ty.percentage != null ? (rc?.result || "").replace(/\(.*?\)/g, "").trim() : "");
  const annualGrade =
    activeExamTerm !== "all" || ty.percentage == null ? "" : ty.grade || t2.grade;

  const fullName = studentFullNameGu(st);
  const standardLabel = isBalvatika
    ? "બાલવાટિકા"
    : String(st.standard || "").trim();
  const stdSec = [standardLabel, st.section].filter(Boolean).join(" / ");
  const year = data.exam.academicYear || "";

  return (
    <div
      className={`pp-sheet annual-result-card${sameAsUpperDesign ? " pp-sheet--upper" : ""}`}
    >
      {/* Use div (not header/aside) — CertificatePrintShell hides aside/header in print */}
      <div className="pp-header">
        <div className="pp-header-badge">પ્રગતિપત્રક</div>

        <div className="pp-header-grid">
          <div className="pp-logo-wrap">
            <SongadhSeal />
          </div>

          <div className="pp-head-main">
            <div className="pp-trust">{brand.trustGu}</div>
            <div className="pp-school">{brand.nameGu}</div>
            <div className="pp-section">{brand.sectionGu}</div>
          </div>

          <GradeLegend />
        </div>

        <div className="pp-year">
          વર્ષ :- <ValueOrBlank value={toGuDigits(year)} w={72} />
        </div>

        <div className="pp-header-bar">
          <div>
            શાળા ડાયસ કોડ :-{" "}
            <strong>{toGuDigits(brand.diseCode) || brand.diseCode}</strong>
          </div>
          <div>
            વિદ્યાર્થીનો UID નં :-{" "}
            <ValueOrBlank value={toGuDigits(st.childUid)} w={110} />
          </div>
        </div>
      </div>

      <div className="pp-student">
        <div className="pp-stu-row">
          <span>
            વિદ્યાર્થીનું નામ :- <ValueOrBlank value={fullName} w={280} />
          </span>
          <span>
            જન્મ તારીખ :-{" "}
            <ValueOrBlank value={toGuDigits(st.dateOfBirth || "")} w={110} />
          </span>
        </div>
        <div className="pp-stu-row">
          <span>
            ધોરણ/વર્ગ :- <ValueOrBlank value={toGuDigits(stdSec)} w={80} />
          </span>
          <span>
            પરીક્ષા નં :-{" "}
            <ValueOrBlank
              value={toGuDigits(st.examSeatNumber || rc?.passNumber)}
              w={70}
            />
          </span>
          <span>
            વર્ગ ક્રમાંક :- <ValueOrBlank value={toGuDigits(st.rollNumber)} w={50} />
          </span>
          <span>
            જ.ર.નંબર :- <ValueOrBlank value={toGuDigits(st.grNumber)} w={90} />
          </span>
        </div>
      </div>

      <div className="pp-body">
        <div className="pp-marks-wrap">
          <MarksTable
            rows={rows}
            splitScheme={false}
            totals={upper404 ? { t1, t2, ty } : undefined}
          />
        </div>
        {(() => {
          const tAtt = rc?.termAttendance;
          const sem1Att = tAtt?.sem1;
          const sem2Att = tAtt?.sem2;
          const annAtt = tAtt?.annual;
          const hasSem1TermAtt =
            sem1Att != null && (sem1Att.total != null || sem1Att.present != null);
          const hasSem2TermAtt =
            sem2Att != null && (sem2Att.total != null || sem2Att.present != null);
          const hasAnnTermAtt =
            annAtt != null && (annAtt.total != null || annAtt.present != null);

          const sem1Present =
            activeExamTerm === "sem2"
              ? null
              : hasSem1TermAtt
                ? sem1Att.present ?? null
                : sem1Res
                  ? rc?.attendancePresent
                  : null;
          const sem1Total =
            activeExamTerm === "sem2"
              ? null
              : hasSem1TermAtt
                ? sem1Att.total ?? null
                : sem1Res
                  ? rc?.attendanceTotal
                  : null;

          const sem2Present =
            activeExamTerm === "sem1"
              ? null
              : hasSem2TermAtt
                ? sem2Att.present ?? null
                : sem2Res
                  ? rc?.attendancePresent
                  : null;
          const sem2Total =
            activeExamTerm === "sem1"
              ? null
              : hasSem2TermAtt
                ? sem2Att.total ?? null
                : sem2Res
                  ? rc?.attendanceTotal
                  : null;

          const showAnnualAtt =
            activeExamTerm === "all" &&
            (Boolean(annualRes) || (hasSem1TermAtt && hasSem2TermAtt));
          const annualPresent = !showAnnualAtt
            ? null
            : hasAnnTermAtt
              ? annAtt.present ?? null
              : annualRes
                ? rc?.attendancePresent
                : null;
          const annualTotal = !showAnnualAtt
            ? null
            : hasAnnTermAtt
              ? annAtt.total ?? null
              : annualRes
                ? rc?.attendanceTotal
                : null;

          return (
            <div className="pp-remarks" aria-label="શેરો">
              <div className="pp-remarks-title">શેરો</div>
              {/* 1 — પ્રથમ સત્ર (full, with result date) */}
              <RemarksBlock
                title="પ્રથમ સત્ર"
                result={sem1Res}
                grade={sem1Grade}
                attendancePresent={sem1Present}
                attendanceTotal={sem1Total}
                showResultDate
                upperPrimaryGradeWords={sameAsUpperDesign}
              />
              {/* 2 — દ્વિતીય સત્ર (no result date on official form) */}
              <RemarksBlock
                title="દ્વિતીય સત્ર"
                result={sem2Res}
                grade={sem2Grade}
                attendancePresent={sem2Present}
                attendanceTotal={sem2Total}
                showResultDate={false}
                upperPrimaryGradeWords={sameAsUpperDesign}
              />
              {/* 3 — વર્ષાન્તે / final block (full, with result date) */}
              <RemarksBlock
                title="વર્ષાન્તે"
                result={annualRes}
                grade={annualGrade}
                attendancePresent={annualPresent}
                attendanceTotal={annualTotal}
                showResultDate
                upperPrimaryGradeWords={sameAsUpperDesign}
              />
            </div>
          );
        })()}
      </div>

      <div className="pp-notice">
        <div className="pp-notice-title">સૂચના :-</div>
        <ol className="pp-notice-list">
          <li>
            ઉનાળાની રજાઓ તા. <span className="pp-dotline pp-dotline-md" /> થી તા.{" "}
            <span className="pp-dotline pp-dotline-md" /> સુધીની રહેશે અને શાળા તા.{" "}
            <span className="pp-dotline pp-dotline-md">
              {toGuDigits(
                data.reportCard?.reopeningDate || data.exam.reopeningDate || "",
              )}
            </span>{" "}
            થી રાબેતા મુજબ શરૂ થશે.
          </li>
          <li>
            જે વિદ્યાર્થી નવા સત્રથી શાળા છોડવા માંગતા હોય તેમણે તા.31 મે સુધીમાં
            લેખીત અરજી આપવાની રહેશે. નહિ તો જૂન તથા પ્રથમ સત્રની ફી ભરવાની રહેશે.
          </li>
          <li>
            ખુલતી શાળાએ નિયત કરેલ ગણવેશ પહેરીને ફરજીયાત આવવાનું રહેશે.
          </li>
          <li>
            ઉનાળા વેકેશન દરમ્યાન શાળાની ઓફિસનો સમય જાહેર રજા સિવાય સવારે{" "}
            <span className="pp-dotline pp-dotline-sm" /> થી{" "}
            <span className="pp-dotline pp-dotline-sm" /> વાગ્યા સુધીનો રહેશે.
          </li>
        </ol>
      </div>

      <div className="pp-footer">
        <div className="pp-sign">વર્ગ શિક્ષકની સહી</div>
        {data.verifyToken ? (
          <ResultVerifyQr
            token={data.verifyToken}
            sizeMm={17.5}
            color="#8b1a1a"
            caption="પરિણામ ચકાસણી QR"
            subCaption="Google Lens થી સ્કેન કરો"
            layout="horizontal"
          />
        ) : null}
        <div className="pp-sign">આચાર્યની સહી</div>
      </div>
      <div className="pp-page-rule" aria-hidden />
    </div>
  );
}

export function SongadhPragatiPatrakCards({
  cards,
}: {
  cards: PragatiPatrakCardData[];
}) {
  return (
    <>
      {cards.map((card, i) => (
        <SongadhPragatiPatrakCard
          key={(card.student as { id?: string }).id || i}
          data={card}
        />
      ))}
    </>
  );
}
