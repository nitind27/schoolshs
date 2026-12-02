"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Award,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Layers,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  DEFAULT_EXAM_GRADE_BANDS,
  requiredMarksForTotal,
} from "@/lib/results/exam-rules";
import { normalizeMarksDisplay, type MarksDisplayMode } from "@/lib/results/exam-terms";
import { cn } from "@/lib/utils";

export type SubjectMarksLike = {
  id?: string;
  name: string;
  code: string;
  type: "numeric" | "grade";
  maxMarks: number;
};

export type ClassExamTermSummary = {
  key: string;
  labelEn: string;
  labelGu: string;
  totalMax: number;
  maxMarks: number;
  internalMax?: number;
  marksDisplay?: MarksDisplayMode;
  passMarks?: number;
  role: "component" | "final";
  subjectScope?: "all" | "computer";
  computerOutOf?: number;
};

export type ClassExamInfo = {
  examId: string | null;
  isPublished?: boolean;
  midExamCount: number;
  totalOutOf: number;
  termsList: ClassExamTermSummary[];
};

function modeLabelGu(mode: MarksDisplayMode): string {
  if (mode === "split") return "પેપર + આંતરિક";
  if (mode === "total") return "કુલ ગુણ";
  return "ફક્ત પેપર";
}

function isComputerCodeOrName(code: string, name: string): boolean {
  const c = code.trim().toUpperCase();
  return c === "COMP" || /કોમ્પ્યુટર|કમ્પ્યુટર|computer|ict/i.test(name);
}

/** Resolve effective max marks of a subject in a specific exam term (e.g. 50 in Std 9 Mid1 vs 80 in Std 10 vs custom subject override). */
export function effectiveSubjectMarksForTerm(
  subj: SubjectMarksLike,
  term: ClassExamTermSummary,
): number {
  if (subj.type === "grade") return 0;
  const isComp = isComputerCodeOrName(subj.code, subj.name);
  if (term.subjectScope === "computer") {
    return isComp ? Number(term.totalMax || term.maxMarks || 0) : 0;
  }
  if (isComp && Number(term.computerOutOf) > 0) {
    return Number(term.computerOutOf);
  }
  const termOutOf = Number(term.totalMax) || (Number(term.maxMarks) || 0) + (Number(term.internalMax) || 0);
  // If subject explicitly has a custom non-100 override (e.g. 40 or 50 set per subject), respect it when term uses 100; otherwise exam term drives 50/80/100!
  if (subj.maxMarks > 0 && subj.maxMarks !== 100 && termOutOf === 100) {
    return subj.maxMarks;
  }
  return termOutOf > 0 ? termOutOf : subj.maxMarks || 100;
}

export function MasterMarksAnalysisCard({
  subjects,
}: {
  subjects: SubjectMarksLike[];
}) {
  const numericSubjects = subjects.filter((s) => s.type !== "grade");
  const gradeSubjects = subjects.filter((s) => s.type === "grade");
  const totalMax = numericSubjects.reduce(
    (sum, s) => sum + (Number(s.maxMarks) > 0 ? Number(s.maxMarks) : 100),
    0,
  );
  const totalPass = numericSubjects.reduce(
    (sum, s) =>
      sum + requiredMarksForTotal(Number(s.maxMarks) > 0 ? Number(s.maxMarks) : 100),
    0,
  );

  return (
    <section className="mx-4 mt-3 mb-1 rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/50 p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-8 w-8 rounded-xl bg-[#0f294a] text-white flex items-center justify-center shrink-0">
            <Calculator className="h-4 w-4 text-amber-300" />
          </span>
          <div>
            <h3 className="text-xs sm:text-sm font-black text-slate-900">
              માસ્ટર વિષય ગુણ વિશ્લેષણ • Subject Marks &amp; Passing Analysis
            </h3>
            <p className="text-[11px] text-slate-500">
              દરેક ધોરણમાં પરીક્ષા પ્રમાણે (50 / 80 / 100) અલગ ગુણ હોઈ શકે — નીચે વર્ગ મુજબ પરીક્ષા વિશ્લેષણ પણ ઉપલબ્ધ છે
            </p>
          </div>
        </div>
        <Link
          href="/exams"
          className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-800 transition-colors"
        >
          પરીક્ષા સ્કીમ (/exams)
          <ExternalLink className="h-3 w-3" />
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
          <div className="text-[10px] font-bold text-slate-500">ગુણ વિષયો (Numeric)</div>
          <div className="text-base sm:text-lg font-black text-slate-900">
            {numericSubjects.length}
          </div>
        </div>
        <div className="rounded-xl border border-violet-200 bg-violet-50/60 px-3 py-2">
          <div className="text-[10px] font-bold text-violet-700">ગ્રેડ વિષયો (Grade)</div>
          <div className="text-base sm:text-lg font-black text-violet-900">
            {gradeSubjects.length}
          </div>
        </div>
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 px-3 py-2">
          <div className="text-[10px] font-bold text-sky-800">ડિફોલ્ટ કુલ ગુણ</div>
          <div className="text-base sm:text-lg font-black text-sky-950">
            {totalMax.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2">
          <div className="text-[10px] font-bold text-emerald-800">લઘુતમ પાસ ગુણ (33%)</div>
          <div className="text-base sm:text-lg font-black text-emerald-900">
            {totalPass.toLocaleString("en-IN")}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
        <span className="font-extrabold text-slate-600 mr-1">ગ્રેડ સ્કેલ:</span>
        {DEFAULT_EXAM_GRADE_BANDS.map((b) => (
          <span
            key={b.grade}
            className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-bold text-slate-700 tabular-nums"
          >
            {b.grade}: {b.minPercent}%+
          </span>
        ))}
      </div>
    </section>
  );
}

export function ClassExamBlueprintPanel({
  classId,
  classStandard,
  classSubjects,
  examInfo,
  examLoading,
  syncingExam,
  onBatchSetMaxMarks,
  onSyncExamNow,
}: {
  classId: string;
  classStandard: string;
  classSubjects: SubjectMarksLike[];
  examInfo: ClassExamInfo | null;
  examLoading: boolean;
  syncingExam?: boolean;
  onBatchSetMaxMarks: (maxMarks: number) => void;
  onSyncExamNow?: () => void;
}) {
  const [selectedTermKey, setSelectedTermKey] = useState<string>("all");

  const terms = examInfo?.termsList || [];
  const generalTerms = terms.filter((t) => t.subjectScope !== "computer");
  const activeTerm =
    selectedTermKey === "all"
      ? null
      : terms.find((t) => t.key === selectedTermKey) || null;

  const numericSubjects = classSubjects.filter((s) => s.type !== "grade");
  const gradeSubjects = classSubjects.filter((s) => s.type === "grade");

  const normStd = String(classStandard || "").trim().replace(/^0+/, "");
  const hasComputerInHs =
    ["11", "12"].includes(normStd) &&
    classSubjects.some((s) => s.code.toUpperCase() === "COMP");

  // Compute accurate per-term class totals (e.g. Std 9 First Exam = 50*7=350, Std 10 First Exam = 80*7=560)
  const termAnalyses = terms.map((term) => {
    const mode = normalizeMarksDisplay(term.marksDisplay, term.internalMax ?? 0);
    const subjMarksList = numericSubjects
      .map((s) => effectiveSubjectMarksForTerm(s, term))
      .filter((m) => m > 0);
    const classTotal = subjMarksList.reduce((acc, m) => acc + m, 0);
    const perSubjectDefaultOutOf =
      Number(term.totalMax) ||
      (Number(term.maxMarks) || 0) + (Number(term.internalMax) || 0);
    const passPerSubject =
      term.passMarks != null
        ? term.passMarks
        : requiredMarksForTotal(
            mode === "total" ? term.totalMax : term.maxMarks || perSubjectDefaultOutOf,
          );
    const classPassTotal = subjMarksList.reduce(
      (acc, m) =>
        acc +
        (m === perSubjectDefaultOutOf
          ? passPerSubject
          : requiredMarksForTotal(m)),
      0,
    );
    return {
      term,
      mode,
      outOfPerSubject: perSubjectDefaultOutOf,
      passPerSubject,
      subjectCount: subjMarksList.length,
      classTotal,
      classPassTotal,
    };
  });

  const activeTermAnalysis = activeTerm
    ? termAnalyses.find((a) => a.term.key === activeTerm.key) || null
    : null;

  const customSubjectMaxSum = numericSubjects.reduce(
    (sum, s) => sum + (Number(s.maxMarks) > 0 ? Number(s.maxMarks) : 100),
    0,
  );
  const fullSessionTotal = termAnalyses
    .filter((a) => a.term.subjectScope !== "computer")
    .reduce((acc, a) => acc + a.classTotal, 0);

  // Distinct per-exam outOf numbers for quick preset buttons (e.g. 50, 80, 100)
  const distinctTermMarks = Array.from(
    new Set([
      ...termAnalyses
        .filter((a) => a.term.subjectScope !== "computer" && a.outOfPerSubject > 0)
        .map((a) => a.outOfPerSubject),
      100,
      80,
      50,
    ]),
  ).sort((a, b) => b - a);

  return (
    <section className="mx-4 mt-3 mb-1 rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-8 w-8 rounded-xl bg-[#0f294a] text-white flex items-center justify-center shrink-0">
            <Layers className="h-4 w-4 text-amber-300" />
          </span>
          <div>
            <h3 className="text-xs sm:text-sm font-black text-slate-900">
              આ વર્ગની પરીક્ષા અને ગુણ વિશ્લેષણ • Per-Exam Marks Analysis
            </h3>
            <p className="text-[11px] text-slate-500">
              {generalTerms.length > 0
                ? "દરેક પરીક્ષા (પ્રથમ / દ્વિતીય / વાર્ષિક) ના 50, 80 કે 100 મુજબ વર્ગના કુલ અને પાસ ગુણ"
                : "/exams સ્કીમ મુજબ આ વર્ગના કુલ ગુણ, પાસ ગુણ અને વિષય વિશ્લેષણ"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {onSyncExamNow && (
            <button
              type="button"
              disabled={syncingExam}
              onClick={onSyncExamNow}
              className="inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 px-3 py-1.5 text-[11px] font-bold text-teal-800 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={cn("h-3 w-3", syncingExam && "animate-spin")} />
              પરીક્ષામાં સિંક કરો
            </button>
          )}
          <Link
            href={
              activeTerm
                ? `/results/term?classId=${classId}&term=${encodeURIComponent(activeTerm.key)}`
                : `/results/term?classId=${classId}`
            }
            className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-[11px] font-bold text-emerald-800 transition-colors"
          >
            <ClipboardCheck className="h-3 w-3" />
            {activeTerm ? `${activeTerm.labelGu || activeTerm.labelEn} માર્ક્સ` : "માર્ક્સ એન્ટ્રી"}
          </Link>
          <Link
            href="/exams"
            className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-800 transition-colors"
          >
            /exams સ્કીમ
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* 4 Live Summary KPIs (Adapts live to Selected Exam Term!) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 tabular-nums">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[10px] font-bold text-slate-500">પસંદ કરેલ વિષયો</div>
          <div className="mt-0.5 text-sm sm:text-base font-black text-slate-900">
            {numericSubjects.length} ગુણ · {gradeSubjects.length} ગ્રેડ
          </div>
        </div>
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
          <div className="text-[10px] font-bold text-sky-800">
            {activeTermAnalysis
              ? `${activeTermAnalysis.term.labelGu || activeTermAnalysis.term.labelEn} (/${activeTermAnalysis.outOfPerSubject})`
              : termAnalyses[0]
                ? `${termAnalyses[0].term.labelGu || termAnalyses[0].term.labelEn} (/${termAnalyses[0].outOfPerSubject})`
                : "૧ પરીક્ષા કુલ ગુણ"}
          </div>
          <div className="mt-0.5 text-sm sm:text-base font-black text-sky-950">
            {(activeTermAnalysis?.classTotal ?? termAnalyses[0]?.classTotal ?? customSubjectMaxSum).toLocaleString("en-IN")}{" "}
            <span className="text-[11px] font-bold text-emerald-700">
              (પાસ: {activeTermAnalysis?.classPassTotal ?? termAnalyses[0]?.classPassTotal ?? 0})
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3">
          <div className="text-[10px] font-bold text-indigo-800">
            બધી પરીક્ષાઓનો કુલ સરવાળો ({generalTerms.length || 1} પરીક્ષા)
          </div>
          <div className="mt-0.5 text-sm sm:text-base font-black text-indigo-950">
            {(fullSessionTotal > 0 ? fullSessionTotal : customSubjectMaxSum).toLocaleString("en-IN")} ગુણ
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
          <div className="text-[10px] font-bold text-emerald-800">પરીક્ષા સ્ટેટસ</div>
          <div className="mt-0.5 text-xs sm:text-sm font-black text-emerald-900 flex items-center gap-1">
            {examLoading ? (
              "લોડ થઈ રહ્યું છે..."
            ) : examInfo?.examId ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                {examInfo.isPublished ? "Published" : "Synced & Ready"}
              </>
            ) : (
              "Save કરતાં જ બનશે"
            )}
          </div>
        </div>
      </div>

      {/* Interactive Exam Term Tabs + Breakdown */}
      {termAnalyses.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1.5">
              <Award className="h-3.5 w-3.5 text-indigo-700" />
              પરીક્ષા પ્રમાણે વિશ્લેષણ જોવા ક્લિક કરો:
            </div>
            <button
              type="button"
              onClick={() => setSelectedTermKey("all")}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition-colors",
                selectedTermKey === "all"
                  ? "bg-[#0f294a] text-white border-[#0f294a]"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100",
              )}
            >
              બધી પરીક્ષા ({termAnalyses.length})
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {termAnalyses.map((item) => {
              const selected = selectedTermKey === item.term.key;
              return (
                <button
                  key={item.term.key}
                  type="button"
                  onClick={() =>
                    setSelectedTermKey((prev) =>
                      prev === item.term.key ? "all" : item.term.key,
                    )
                  }
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-left text-xs transition-all flex items-center justify-between gap-2",
                    selected
                      ? "border-[#0f294a] bg-blue-50/80 ring-2 ring-[#0f294a]/20"
                      : item.term.role === "final"
                        ? "border-amber-200 bg-amber-50/70 hover:border-amber-300"
                        : "border-slate-200 bg-white hover:border-slate-300",
                  )}
                >
                  <div className="min-w-0">
                    <div className="font-extrabold text-slate-900 truncate">
                      {item.term.labelGu || item.term.labelEn}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500">
                      {modeLabelGu(item.mode)} · {item.subjectCount} વિષય
                      {item.term.subjectScope === "computer" ? " · કમ્પ્યુટર" : ""}
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className="font-black text-slate-900">
                      /{item.outOfPerSubject}{" "}
                      <span className="text-[10px] font-bold text-indigo-700">
                        (કુલ {item.classTotal})
                      </span>
                    </div>
                    <div className="text-[10px] font-bold text-emerald-700">
                      પાસ: {item.passPerSubject} / વિષય
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Focused Subject-Wise Marks Breakdown Table when a Term is clicked */}
          {activeTerm && numericSubjects.length > 0 && (
            <div className="rounded-xl border border-blue-200 bg-white overflow-hidden">
              <div className="px-3 py-2 bg-blue-50/70 border-b border-blue-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-black text-[#0f294a]">
                  {activeTerm.labelGu || activeTerm.labelEn} — દરેક વિષયના ગુણ અને પાસ વિગત
                </span>
                <span className="font-bold text-slate-600 tabular-nums">
                  કુલ: {activeTermAnalysis?.classTotal ?? 0} • પાસ લઘુતમ: {activeTermAnalysis?.classPassTotal ?? 0}
                </span>
              </div>
              <div className="p-2.5 flex flex-wrap gap-1.5">
                {classSubjects.map((s) => {
                  const m = effectiveSubjectMarksForTerm(s, activeTerm);
                  const p = m > 0 ? requiredMarksForTotal(m) : 0;
                  return (
                    <span
                      key={`${s.code}-${s.name}`}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold tabular-nums",
                        s.type === "grade" || m === 0
                          ? "bg-violet-50 border-violet-200 text-violet-800"
                          : "bg-slate-50 border-slate-200 text-slate-800",
                      )}
                    >
                      <span>{s.name}:</span>
                      {s.type === "grade" ? (
                        <span>ગ્રેડ</span>
                      ) : m === 0 ? (
                        <span>N/A</span>
                      ) : (
                        <span className="text-[#0f294a] font-black">
                          /{m} <em className="not-italic text-emerald-700 font-bold">(પાસ {p})</em>
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Batch Max Marks Presets */}
      {numericSubjects.length > 0 && (
        <div className="pt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70">
          <span className="text-[11px] font-bold text-slate-600 inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
            વિષય ડિફોલ્ટ કુલ ગુણ બદલો:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {distinctTermMarks.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onBatchSetMaxMarks(m)}
                className="rounded-lg border border-slate-300 bg-white hover:bg-[#0f294a] hover:text-white hover:border-[#0f294a] px-2.5 py-1 text-[11px] font-extrabold text-slate-800 transition-colors tabular-nums"
              >
                બધા = {m} ગુણ (પાસ {requiredMarksForTotal(m)})
              </button>
            ))}
          </div>
        </div>
      )}

      {hasComputerInHs && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
          ધોરણ {normStd} માં કમ્પ્યુટર (COMP) માર્કશીટ પર ગણાતું નથી; રિઝલ્ટ/પરીક્ષા સમયે તે આપોઆપ ફિલ્ટર થશે.
        </div>
      )}
    </section>
  );
}
