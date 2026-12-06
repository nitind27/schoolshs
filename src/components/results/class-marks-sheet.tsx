"use client";

import type { ReactNode } from "react";
import type {
  MarksSheetConfig,
  MarksSheetExamRowDef,
  MarksSheetSubjectDef,
} from "@/lib/results/marks-sheet-config";
import type {
  ComputedMarksSheet,
  SubjectMarksInput,
} from "@/lib/results/marks-sheet-calculations";
import {
  computeStudentMarksSheet,
  assignSheetRanks,
  rowPassFail,
  subjectPassFail,
} from "@/lib/results/marks-sheet-calculations";
import { isSubjectPassing } from "@/lib/results/exam-rules";
import { studentFullNameGu } from "@/lib/student-names";

function isComputerSubjectCol(sub: MarksSheetSubjectDef): boolean {
  const c = String(sub.code || "").trim().toUpperCase();
  if (c === "COMP" || c === "ICT") return true;
  return /computer|કોમ્પ્યુટર|કમ્પ્યુટર|ict/i.test(String(sub.name || ""));
}

/** Cell editable only when row scope matches subject (Computer rows ↔ COMP only). */
function cellAllowedForRow(
  row: MarksSheetExamRowDef,
  sub: MarksSheetSubjectDef,
  hasComputerRows: boolean,
): boolean {
  const computerCol = isComputerSubjectCol(sub);
  if (row.subjectScope === "computer") return computerCol;
  if (
    hasComputerRows &&
    computerCol &&
    (row.kind === "first" ||
      row.kind === "second" ||
      row.kind === "third" ||
      row.kind === "term" ||
      row.kind === "annual" ||
      row.kind === "internal" ||
      row.scoreType === "paper" ||
      row.scoreType === "internal")
  ) {
    return false;
  }
  return true;
}

export type MarksSheetStudent = {
  id: string;
  verifyToken?: string | null;
  firstName: string;
  middleName?: string | null;
  surname: string;
  firstNameGu?: string | null;
  middleNameGu?: string | null;
  surnameGu?: string | null;
  rollNumber?: string | null;
  grNumber?: string | null;
  dateOfBirth: string;
  examSeatNumber?: string | null;
  examNumber: number | string;
  passNumber: string;
  attendancePresent: number | null;
  attendanceTotal: number | null;
  subjectInputs: SubjectMarksInput[];
  computed: ComputedMarksSheet;
  finalTotal: number;
  percentage: number | null;
  rank: number | null;
};

const RED = "#c41e3a";
const BORDER = "1px solid #000";

const CELL: React.CSSProperties = {
  border: BORDER,
  padding: "5px 6px",
  textAlign: "center",
  verticalAlign: "middle",
  fontSize: "10px",
  lineHeight: 1.3,
  boxSizing: "border-box",
};

const LABEL: React.CSSProperties = {
  ...CELL,
  textAlign: "left",
  fontWeight: 700,
  whiteSpace: "nowrap",
  paddingLeft: "8px",
};

const META_LABEL: React.CSSProperties = {
  ...CELL,
  fontWeight: 700,
  fontSize: "9.5px",
  padding: "5px 4px",
};

const MAX_COL: React.CSSProperties = {
  ...CELL,
  width: "30px",
  minWidth: "30px",
  fontWeight: 700,
  padding: "4px 3px",
};

const SUBJECT_COL: React.CSSProperties = {
  ...CELL,
  width: "36px",
  minWidth: "36px",
  padding: "4px 3px",
};

const SUMMARY_COL: React.CSSProperties = {
  ...CELL,
  width: "44px",
  minWidth: "44px",
};

/** Prefer self-hosted next/font var so print keeps correct Gujarati matras (રુ ≠ રૂ). */
const GUJARATI_FONT =
  'var(--font-noto-gujarati), "Noto Sans Gujarati", "Nirmala UI", Shruti, sans-serif';

const TABLE_BASE: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  tableLayout: "fixed",
  fontFamily: GUJARATI_FONT,
  color: "#000",
  fontSynthesis: "none",
  letterSpacing: 0,
  wordSpacing: 0,
  textRendering: "optimizeLegibility",
};

function studentName(st: MarksSheetStudent) {
  return studentFullNameGu(st);
}

function displayValue(v: string | number | null | undefined) {
  if (v == null || v === "") return "";
  return String(v);
}

function termMarkedAbsent(input: SubjectMarksInput | undefined, keys: string[]) {
  return keys.some((key) => input?.absent?.[key]);
}

function VerticalLabel({
  children,
  height = 76,
}: {
  children: React.ReactNode;
  height?: number;
}) {
  return (
    <div
      className="marks-sheet-vertical-label"
      style={{
        writingMode: "vertical-rl",
        transform: "rotate(180deg)",
        height,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "9px",
        fontWeight: 600,
        lineHeight: 1.1,
        margin: "0 auto",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </div>
  );
}

function MarksInput({
  value,
  onChange,
  max,
  type = "number",
  width = 48,
}: {
  value: string | number | null;
  onChange?: (v: string) => void;
  max?: number;
  type?: "number" | "text";
  width?: number;
}) {
  return (
    <input
      type={type}
      value={value ?? ""}
      max={max}
      onChange={(e) => onChange?.(e.target.value)}
      className="marks-sheet-input"
      style={{
        width: "100%",
        maxWidth: width,
        border: "none",
        background: "transparent",
        textAlign: "center",
        fontSize: "10px",
        padding: 0,
        outline: "none",
      }}
    />
  );
}

function StudentInfoHeader({
  name,
  standard,
  section,
  student,
  editable,
  onMetaChange,
}: {
  name: string;
  standard: string;
  section: string;
  student: MarksSheetStudent;
  editable: boolean;
  onMetaChange: (patch: Partial<MarksSheetStudent>) => void;
}) {
  const metaLabels = [
    "પરીક્ષા નંબર",
    "રોલ નંબર",
    "જી. આર. નંબર",
    "જન્મ તારીખ",
    "કુલ હાજરી",
    "કુલ હાજર દિવસ",
  ];

  return (
    <table className="marks-sheet-info-table" style={TABLE_BASE}>
      <colgroup>
        <col style={{ width: "16.666%" }} />
        <col style={{ width: "16.666%" }} />
        <col style={{ width: "16.666%" }} />
        <col style={{ width: "16.666%" }} />
        <col style={{ width: "16.666%" }} />
        <col style={{ width: "16.666%" }} />
      </colgroup>
      <tbody>
        <tr>
          <td
            colSpan={4}
            style={{
              ...LABEL,
              fontSize: "11px",
              fontFamily: GUJARATI_FONT,
              fontSynthesis: "none",
              letterSpacing: 0,
            }}
          >
            વિદ્યાર્થીનું નામ :-{" "}
            <span
              className="marks-sheet-student-name"
              style={{
                fontWeight: 600,
                fontFamily: GUJARATI_FONT,
                fontSynthesis: "none",
                letterSpacing: 0,
              }}
            >
              {name}
            </span>
          </td>
          <td style={{ ...CELL, fontWeight: 700, fontSize: "11px" }}>
            ધોરણ-{standard}
          </td>
          <td style={{ ...CELL, fontWeight: 700, fontSize: "11px" }}>
            વર્ગ - {section}
          </td>
        </tr>
        <tr>
          {metaLabels.map((label) => (
            <td key={label} style={META_LABEL}>
              {label}
            </td>
          ))}
        </tr>
        <tr>
          <td style={CELL}>
            {editable ? (
              <MarksInput
                value={student.passNumber}
                type="text"
                onChange={(v) => onMetaChange({ passNumber: v })}
              />
            ) : (
              student.passNumber
            )}
          </td>
          <td style={CELL}>{student.rollNumber || ""}</td>
          <td style={CELL}>{student.grNumber || ""}</td>
          <td style={CELL}>{student.dateOfBirth || ""}</td>
          <td style={CELL}>
            {editable ? (
              <MarksInput
                value={student.attendanceTotal}
                onChange={(v) =>
                  onMetaChange({
                    attendanceTotal: v === "" ? null : Number(v),
                  })
                }
              />
            ) : (
              displayValue(student.attendanceTotal)
            )}
          </td>
          <td style={CELL}>
            {editable ? (
              <MarksInput
                value={student.attendancePresent}
                onChange={(v) =>
                  onMetaChange({
                    attendancePresent: v === "" ? null : Number(v),
                  })
                }
              />
            ) : (
              displayValue(student.attendancePresent)
            )}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function StudentFooter({
  result,
  percentage,
  rank,
}: {
  result: string;
  percentage: number | null;
  rank: number | null;
}) {
  const isFail = String(result || "").trim() === "નાપાસ";
  return (
    <table
      className="marks-sheet-footer-table"
      style={{ ...TABLE_BASE, marginTop: "-1px" }}
    >
      <colgroup>
        <col style={{ width: "33.333%" }} />
        <col style={{ width: "33.333%" }} />
        <col style={{ width: "33.333%" }} />
      </colgroup>
      <tbody>
        <tr>
          <td
            style={{
              ...LABEL,
              fontWeight: 700,
              color: isFail ? RED : undefined,
            }}
          >
            પરિણામ :- {result || "પાસ"}
          </td>
          <td
            style={{
              ...CELL,
              textAlign: "left",
              paddingLeft: "10px",
              fontWeight: 600,
            }}
          >
            ટકાવારી :-{" "}
            {percentage != null ? Number(percentage).toFixed(2) : ""}
          </td>
          <td
            style={{
              ...CELL,
              textAlign: "left",
              paddingLeft: "10px",
              fontWeight: 600,
            }}
          >
            {!isFail ? `ક્રમ :- ${rank != null && rank > 0 ? rank : ""}` : ""}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function isRedRow(kind: MarksSheetExamRowDef["kind"]) {
  return kind === "converted" || kind === "final" || kind === "total";
}

function StudentMarksBlock({
  student,
  config,
  standard,
  section,
  schoolCode,
  editable,
  onChange,
}: {
  student: MarksSheetStudent;
  config: MarksSheetConfig;
  standard: string;
  section: string;
  schoolCode?: string | null;
  editable: boolean;
  onChange: (student: MarksSheetStudent) => void;
}) {
  const { computed, subjectInputs } = student;
  const name = studentName(student);
  const numericCount = config.subjects.filter(
    (s) => s.type === "numeric",
  ).length;

  const updateSubject = (code: string, patch: Partial<SubjectMarksInput>) => {
    const nextInputs = subjectInputs.map((s) =>
      s.subject.code === code ? { ...s, ...patch } : s,
    );
    const nextComputed = computeStudentMarksSheet(config, nextInputs);
    onChange({
      ...student,
      subjectInputs: nextInputs,
      computed: nextComputed,
      finalTotal: Number(nextComputed.summaryCells.final) || 0,
      percentage: nextComputed.footer.percentage,
    });
  };

  const updateMeta = (patch: Partial<MarksSheetStudent>) => {
    onChange({ ...student, ...patch });
  };

  const rowMaxTotal = (kind: MarksSheetExamRowDef["kind"]) => {
    const perSubject: Record<string, number> = {
      first: 50,
      second: 50,
      third: 50,
      internal: 20,
      annual: 80,
      total: config.totalTermMax || 200,
      converted: 100,
      achievement: 15,
      grace: 10,
      final: 100,
    };
    const per = perSubject[kind];
    return per ? per * numericCount : null;
  };

  const hasComputerRows = config.examRows.some((r) => r.subjectScope === "computer");
  const hasGradeSummaryRow = config.examRows.some(
    (r) => r.kind === "converted" || r.kind === "final",
  );
  const hasFinalRow = config.examRows.some((r) => r.kind === "final");
  const lastExamRowKey = config.examRows[config.examRows.length - 1]?.key;
  const examRowCount = config.examRows.length;
  const subjectCount = config.subjects.length;
  /**
   * A4 pack:
   * - compact = 4/page (few exam rows)
   * - standard = 3/page
   * School 24261004405 (esp. Std 11–12): many subject columns + different row
   * scheme — never use ultra-compact 4/page; keep 3 equal blocks.
   */
  const isSongadhHs = schoolCode === "24261004405";
  const hsWide =
    isSongadhHs &&
    (["11", "12"].includes(String(standard || "").replace(/^0+/, "")) ||
      subjectCount >= 8);
  const printDensity: "compact" | "standard" | "hs" =
    hsWide ? "hs" : examRowCount <= 4 ? "compact" : "standard";
  const isCompactSheet = printDensity === "compact";

  const subjectResultKinds = new Set([
    "first",
    "second",
    "third",
    "term",
    "annual",
    "converted",
    "final",
  ]);

  const renderSubjectMarkCell = (
    sub: MarksSheetSubjectDef,
    row: MarksSheetExamRowDef,
    value: string | number | null | undefined,
    opts?: { editableNode?: ReactNode; forceFailColor?: boolean },
  ) => {
    const raw = value == null || value === "" ? null : value;
    const numVal =
      raw == null || raw === "AB" ? null : Number(String(raw).replace(/,/g, ""));
    const showPf =
      sub.type === "numeric" &&
      subjectResultKinds.has(row.kind) &&
      numVal != null &&
      Number.isFinite(numVal);
    const subjectMax =
      row.kind === "converted" || row.kind === "final"
        ? 100
        : row.maxMarks != null && row.maxMarks > 0
          ? row.maxMarks
          : 100;
    const pf = showPf ? subjectPassFail(numVal, subjectMax) : "";
    const failed =
      opts?.forceFailColor ||
      (pf === "નાપાસ") ||
      (showPf && !isSubjectPassing(numVal!, subjectMax));

    return (
      <td
        key={sub.code}
        style={{
          ...SUBJECT_COL,
          color: failed || isRedRow(row.kind) ? RED : undefined,
          fontWeight: failed || isRedRow(row.kind) ? 700 : 400,
          verticalAlign: "middle",
        }}
      >
        {opts?.editableNode != null ? (
          opts.editableNode
        ) : (
          <div style={{ lineHeight: 1.15 }}>
            <div>{displayValue(raw)}</div>
            {pf ? (
              <div
                style={{
                  fontSize: "8px",
                  fontWeight: 700,
                  color: pf === "નાપાસ" ? RED : "#166534",
                }}
              >
                {pf}
              </div>
            ) : null}
          </div>
        )}
      </td>
    );
  };

  const renderRow = (row: MarksSheetExamRowDef) => {
    const redRow = isRedRow(row.kind);
    const rowTotal = computed.summaryCells[row.key] as number | string | null;
    const isComputerRow = row.subjectScope === "computer";
    const rowMax =
      row.maxMarks != null
        ? isComputerRow
          ? row.maxMarks
          : row.maxMarks * numericCount
        : rowMaxTotal(row.kind);
    const rowResult = rowPassFail(
      typeof rowTotal === "number" ? rowTotal : Number(rowTotal) || null,
      rowMax,
    );
    const showResult =
      row.kind === "first" ||
      row.kind === "second" ||
      row.kind === "third" ||
      row.kind === "term" ||
      row.kind === "annual" ||
      row.kind === "final";
    const resultText =
      row.kind === "final"
        ? computed.footer.result || rowResult || ""
        : showResult
          ? rowResult
          : "";
    const resultFail = resultText === "નાપાસ";

    return (
      <tr
        key={row.key}
        style={
          row.kind === "max"
            ? { background: "#f8fafc" }
            : isComputerRow
              ? { background: "rgba(14, 165, 233, 0.06)" }
              : undefined
        }
      >
        <td style={LABEL}>
          {row.label}
          {isComputerRow ? (
            <span style={{ marginLeft: 4, fontSize: 8, color: "#0369a1" }}>
              (કોમ્પ)
            </span>
          ) : null}
        </td>
        <td style={MAX_COL}>
          {row.kind === "max" ? "ગુણ" : (row.maxMarks ?? "")}
        </td>
        {config.subjects.map((sub) => {
          const input = subjectInputs.find((s) => s.subject.code === sub.code)!;
          const cells = computed.subjectCells[sub.code];
          const allowed = cellAllowedForRow(row, sub, hasComputerRows);

          if (row.kind === "max") {
            return (
              <td key={sub.code} style={SUBJECT_COL}>
                {hasComputerRows && isComputerSubjectCol(sub) && config.computerTermMax
                  ? config.computerTermMax
                  : ""}
              </td>
            );
          }

          if (!allowed) {
            if (
              row.subjectScope === "computer" ||
              row.kind === "first" ||
              row.kind === "second" ||
              row.kind === "third" ||
              row.kind === "term" ||
              row.kind === "annual" ||
              row.kind === "internal" ||
              row.scoreType === "paper" ||
              row.scoreType === "internal"
            ) {
              return (
                <td key={sub.code} style={{ ...SUBJECT_COL, color: "#94a3b8" }}>
                  —
                </td>
              );
            }
          }

          if (sub.type === "grade") {
            const showGrade = hasGradeSummaryRow
              ? ["converted", "final"].includes(row.kind)
              : row.key === lastExamRowKey;
            return (
              <td
                key={sub.code}
                style={{
                  ...SUBJECT_COL,
                  color: redRow ? RED : undefined,
                  fontWeight: redRow ? 700 : 400,
                }}
              >
                {editable && showGrade ? (
                  <MarksInput
                    value={input.letterGrade}
                    type="text"
                    onChange={(v) =>
                      updateSubject(sub.code, { letterGrade: v || null })
                    }
                    width={28}
                  />
                ) : (
                  displayValue(showGrade ? cells.final ?? cells[row.key] : "")
                )}
              </td>
            );
          }

          const fieldMap: Record<string, keyof SubjectMarksInput> = {
            first: "first",
            second: "second",
            third: "third",
            internal: "internal",
            annual: "annual",
            achievement: "achievement",
            special: "special",
            grace: "grace",
          };
          const field = fieldMap[row.kind];

          if (row.scoreType === "internal" && row.termKey) {
            const scoreKey = row.termKey;
            if (termMarkedAbsent(input, [scoreKey])) {
              return (
                <td key={sub.code} style={{ ...SUBJECT_COL, color: "#b45309", fontWeight: 700 }}>
                  AB
                </td>
              );
            }
            const current =
              input.internalScores?.[scoreKey] ??
              (scoreKey === "final" ? input.internal : null);
            if (editable) {
              return (
                <td key={sub.code} style={SUBJECT_COL}>
                  <MarksInput
                    value={current}
                    max={row.maxMarks ?? undefined}
                    onChange={(v) => {
                      const nextVal = v === "" ? null : Number(v);
                      const internalScores = {
                        ...(input.internalScores || {}),
                        [scoreKey]: nextVal,
                      };
                      updateSubject(sub.code, {
                        internalScores,
                        ...(scoreKey === "final" ? { internal: nextVal } : {}),
                      });
                    }}
                    width={30}
                  />
                </td>
              );
            }
            return renderSubjectMarkCell(sub, row, cells[row.key] ?? current);
          }

          if (
            row.kind === "term" ||
            (row.termKey &&
              (row.kind === "first" ||
                row.kind === "second" ||
                row.kind === "third"))
          ) {
            const scoreKey = row.termKey || row.key;
            if (termMarkedAbsent(input, [scoreKey])) {
              return (
                <td key={sub.code} style={{ ...SUBJECT_COL, color: "#b45309", fontWeight: 700 }}>
                  AB
                </td>
              );
            }
            const current =
              (input.scores && input.scores[scoreKey] != null
                ? input.scores[scoreKey]
                : field
                  ? (input[field] as number | null)
                  : null) ?? null;
            if (editable) {
              return (
                <td key={sub.code} style={SUBJECT_COL}>
                  <MarksInput
                    value={current}
                    max={row.maxMarks ?? undefined}
                    onChange={(v) => {
                      const nextVal = v === "" ? null : Number(v);
                      const scores = {
                        ...(input.scores || {}),
                        [scoreKey]: nextVal,
                      };
                      const patch: Partial<SubjectMarksInput> = { scores };
                      if (row.kind === "first" || scoreKey === "mid1")
                        patch.first = nextVal;
                      if (row.kind === "second" || scoreKey === "mid2")
                        patch.second = nextVal;
                      if (row.kind === "third" || scoreKey === "mid3")
                        patch.third = nextVal;
                      updateSubject(sub.code, patch);
                    }}
                    width={30}
                  />
                </td>
              );
            }
            return renderSubjectMarkCell(sub, row, cells[row.key] ?? current);
          }

          if (field) {
            const absentKeys =
              field === "annual"
                ? ["final", "annual"]
                : field === "first"
                  ? ["mid1", "first"]
                  : field === "second"
                    ? ["mid2", "second"]
                    : field === "third"
                      ? ["mid3", "third"]
                      : field === "internal"
                        ? ["final"]
                        : [];
            if (absentKeys.length && termMarkedAbsent(input, absentKeys)) {
              return (
                <td key={sub.code} style={{ ...SUBJECT_COL, color: "#b45309", fontWeight: 700 }}>
                  AB
                </td>
              );
            }
            if (editable) {
              return (
                <td key={sub.code} style={SUBJECT_COL}>
                  <MarksInput
                    value={input[field] as number | null}
                    max={row.maxMarks ?? undefined}
                    onChange={(v) =>
                      updateSubject(sub.code, {
                        [field]: v === "" ? null : Number(v),
                      })
                    }
                    width={30}
                  />
                </td>
              );
            }
            return renderSubjectMarkCell(
              sub,
              row,
              cells[row.key] ?? (input[field] as number | null),
            );
          }

          return renderSubjectMarkCell(sub, row, cells[row.key]);
        })}
        <td style={{ ...SUMMARY_COL, color: RED, fontWeight: 700 }}>
          {row.kind === "max" ? "" : displayValue(rowTotal)}
        </td>
        <td
          style={{
            ...SUMMARY_COL,
            color: resultFail ? RED : resultText === "પાસ" ? "#166534" : undefined,
            fontWeight: resultText ? 700 : 400,
          }}
        >
          {resultText}
        </td>
        <td style={{ ...SUMMARY_COL, fontWeight: 700 }}>
          {(hasFinalRow ? row.kind === "final" : row.key === lastExamRowKey)
            ? displayValue(
                computed.footer.rank ??
                  (computed.summaryCells.rank as number | null),
              )
            : ""}
        </td>
      </tr>
    );
  };

  return (
    <div
      className={`marks-sheet-block marks-sheet-block--${printDensity}`}
      style={{ marginBottom: isCompactSheet ? "18px" : "24px", breakInside: "avoid" }}
    >
      <StudentInfoHeader
        name={name}
        standard={standard}
        section={section}
        student={student}
        editable={editable}
        onMetaChange={updateMeta}
      />

      <table
        className="marks-sheet-table"
        style={{ ...TABLE_BASE, marginTop: "-1px" }}
      >
        <tbody>
          <tr>
            <td colSpan={2} style={{ ...LABEL, textAlign: "center" }}>
              વિષય
            </td>
            {config.subjects.map((sub) => (
              <td
                key={sub.code}
                style={{ ...SUBJECT_COL, padding: "6px 2px", height: "84px" }}
              >
                <VerticalLabel>{sub.name}</VerticalLabel>
              </td>
            ))}
            <td style={{ ...SUMMARY_COL, padding: "6px 2px", height: "84px" }}>
              <VerticalLabel height={70}>કુલ ગુણ</VerticalLabel>
            </td>
            <td style={{ ...SUMMARY_COL, padding: "6px 2px", height: "84px" }}>
              <VerticalLabel height={70}>પરિણામ</VerticalLabel>
            </td>
            <td style={{ ...SUMMARY_COL, padding: "6px 2px", height: "84px" }}>
              <VerticalLabel height={50}>ક્રમ</VerticalLabel>
            </td>
          </tr>
          {config.examRows.map((row) => renderRow(row))}
        </tbody>
      </table>

      <StudentFooter
        result={computed.footer.result || "પાસ"}
        percentage={computed.footer.percentage}
        rank={computed.footer.rank}
      />
    </div>
  );
}

export function ClassMarksSheetView({
  students,
  config,
  standard,
  section,
  schoolCode,
  editable = true,
  onStudentsChange,
  visibleStudentIds,
}: {
  students: MarksSheetStudent[];
  config: MarksSheetConfig;
  standard: string;
  section: string;
  schoolCode?: string | null;
  editable?: boolean;
  onStudentsChange?: (students: MarksSheetStudent[]) => void;
  /**
   * Display filter: fakt aa IDs na blocks render thase.
   * Rank/edit hamesha FULL students list par j ganase (subset par nahi).
   */
  visibleStudentIds?: Set<string> | null;
}) {
  const handleStudentChange = (idx: number, updated: MarksSheetStudent) => {
    if (!onStudentsChange) return;
    const next = students.map((s, i) => (i === idx ? updated : s));
    const ranked = assignSheetRanks(
      next.map((s) => ({
        ...s,
        finalTotal: Number(s.computed.summaryCells.final) || 0,
        percentage: s.computed.footer.percentage,
        result: s.computed.footer.result || "",
      })),
    );
    onStudentsChange(
      ranked.map((s) => ({
        ...s,
        computed: {
          ...s.computed,
          footer: { ...s.computed.footer, rank: s.rank },
          summaryCells: { ...s.computed.summaryCells, rank: s.rank },
        },
      })),
    );
  };

  const visibleStudents = visibleStudentIds
    ? students.filter((s) => visibleStudentIds.has(s.id))
    : students;

  return (
    <div className="marks-sheet-bundle">
      {visibleStudents.map((st) => {
        const idx = students.findIndex((s) => s.id === st.id);
        return (
          <StudentMarksBlock
            key={st.id}
            student={st}
            config={config}
            standard={standard}
            section={section}
            schoolCode={schoolCode}
            editable={editable}
            onChange={(updated) => handleStudentChange(idx, updated)}
          />
        );
      })}
      <style jsx global>{`
        .marks-sheet-info-table td,
        .marks-sheet-table td,
        .marks-sheet-footer-table td {
          box-sizing: border-box;
        }
        .marks-sheet-input:focus {
          background: #fffde7;
          outline: 1px solid #f59e0b;
        }
        @media print {
          .marks-sheet-bundle,
          .marks-sheet-bundle * {
            font-family: ${GUJARATI_FONT} !important;
            font-synthesis: none !important;
            letter-spacing: 0 !important;
            word-spacing: 0 !important;
          }
          .marks-sheet-student-name,
          .marks-sheet-student-name * {
            font-weight: 600 !important;
            font-synthesis: none !important;
          }
          .marks-sheet-bundle {
            display: block !important;
            width: 100% !important;
            max-width: 200mm !important;
            margin: 0 auto !important;
          }
          /* Equal A4 slots — page fill, no waste / no cut */
          .marks-sheet-block {
            display: flex !important;
            flex-direction: column !important;
            box-sizing: border-box !important;
            width: 100% !important;
            overflow: hidden !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .marks-sheet-block > .marks-sheet-info-table,
          .marks-sheet-block > .marks-sheet-footer-table {
            flex: 0 0 auto !important;
            width: 100% !important;
          }
          .marks-sheet-block > .marks-sheet-table {
            flex: 1 1 auto !important;
            width: 100% !important;
            min-height: 0 !important;
          }
          .marks-sheet-info-table,
          .marks-sheet-table,
          .marks-sheet-footer-table {
            width: 100% !important;
            max-width: 100% !important;
            table-layout: fixed !important;
          }
          .marks-sheet-input {
            border: none !important;
            outline: none !important;
            background: transparent !important;
            max-width: 100% !important;
            line-height: 1 !important;
          }

          /* Standard sheet: exactly 3 equal blocks per A4 */
          .marks-sheet-block--standard {
            height: 92mm !important;
            max-height: 92mm !important;
            margin: 0 0 2.5mm !important;
          }
          .marks-sheet-block--standard:nth-child(3n) {
            break-after: page !important;
            page-break-after: always !important;
            margin-bottom: 0 !important;
          }
          .marks-sheet-block--standard:last-child {
            break-after: auto !important;
            page-break-after: auto !important;
          }
          .marks-sheet-block--standard .marks-sheet-info-table td,
          .marks-sheet-block--standard .marks-sheet-footer-table td {
            height: 11px !important;
            padding: 0 2px !important;
            font-size: 7.5px !important;
            line-height: 1.05 !important;
          }
          .marks-sheet-block--standard .marks-sheet-table td {
            height: 10px !important;
            padding: 0 1px !important;
            font-size: 7px !important;
            line-height: 1 !important;
          }
          .marks-sheet-block--standard .marks-sheet-table tr:first-child td {
            height: 38px !important;
            padding: 0 !important;
          }
          .marks-sheet-block--standard .marks-sheet-vertical-label {
            height: 34px !important;
            font-size: 6px !important;
            line-height: 1 !important;
          }
          .marks-sheet-block--standard .marks-sheet-input {
            font-size: 7px !important;
          }

          /* Compact (few exam rows): 4 equal blocks per A4 */
          .marks-sheet-block--compact {
            height: 68mm !important;
            max-height: 68mm !important;
            margin: 0 0 2.5mm !important;
          }
          .marks-sheet-block--compact:nth-child(4n) {
            break-after: page !important;
            page-break-after: always !important;
            margin-bottom: 0 !important;
          }
          .marks-sheet-block--compact:last-child {
            break-after: auto !important;
            page-break-after: auto !important;
          }
          .marks-sheet-block--compact .marks-sheet-info-table td,
          .marks-sheet-block--compact .marks-sheet-footer-table td {
            height: 13px !important;
            padding: 1px 3px !important;
            font-size: 8px !important;
            line-height: 1.1 !important;
          }
          .marks-sheet-block--compact .marks-sheet-table td {
            height: 14px !important;
            padding: 1px 2px !important;
            font-size: 8px !important;
            line-height: 1.1 !important;
          }
          .marks-sheet-block--compact .marks-sheet-table tr:first-child td {
            height: 42px !important;
            padding: 1px !important;
          }
          .marks-sheet-block--compact .marks-sheet-vertical-label {
            height: 38px !important;
            font-size: 7px !important;
            line-height: 1.05 !important;
          }
          .marks-sheet-block--compact .marks-sheet-input {
            font-size: 7.5px !important;
          }

          /* 24261004405 (Std 9–12): 3 equal A4 slots — room for wide subject grid */
          .marks-sheet-block--hs {
            height: 92mm !important;
            max-height: 92mm !important;
            margin: 0 0 2.5mm !important;
          }
          .marks-sheet-block--hs:nth-child(3n) {
            break-after: page !important;
            page-break-after: always !important;
            margin-bottom: 0 !important;
          }
          .marks-sheet-block--hs:last-child {
            break-after: auto !important;
            page-break-after: auto !important;
          }
          .marks-sheet-block--hs .marks-sheet-info-table td,
          .marks-sheet-block--hs .marks-sheet-footer-table td {
            height: 12px !important;
            padding: 0 2px !important;
            font-size: 7.5px !important;
            line-height: 1.05 !important;
          }
          .marks-sheet-block--hs .marks-sheet-table td {
            height: 11px !important;
            padding: 0 1px !important;
            font-size: 7px !important;
            line-height: 1 !important;
          }
          .marks-sheet-block--hs .marks-sheet-table tr:first-child td {
            height: 40px !important;
            padding: 0 !important;
          }
          .marks-sheet-block--hs .marks-sheet-vertical-label {
            height: 36px !important;
            font-size: 6px !important;
            line-height: 1 !important;
          }
          .marks-sheet-block--hs .marks-sheet-input {
            font-size: 7px !important;
          }
        }
      `}</style>
    </div>
  );
}
