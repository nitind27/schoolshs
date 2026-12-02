"use client";

import { Spinner, PageLoader } from "@/components/ui/loader";
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  ArrowLeft,
  Save,
  CheckCircle2,
  AlertCircle,
  Printer,
} from "lucide-react";
import { useT } from "@/i18n/locale-provider";
import { DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";
import { compareRollNumbers } from "@/lib/attendance";
import type { ExamTermKey, MarksDisplayMode } from "@/lib/results/exam-terms";
import { studentFullNameGu } from "@/lib/student-names";
import { cn } from "@/lib/utils";

type SubjectMark = {
  subjectCode: string;
  subjectName: string;
  subjectType: "numeric" | "grade";
  examSubjectId: string | null;
  termValue: number | null;
  /** Raw paper mark (before paper+internal folding) */
  paperValue?: number | null;
  /** Raw internal mark, even when termValue already shows the total */
  internalRawValue?: number | null;
  hasSplitMarks?: boolean;
  internalValue?: number | null;
  paperMax?: number;
  internalMax?: number;
  marksDisplay?: MarksDisplayMode;
  isComputer?: boolean;
  letterGrade?: string | null;
  isAbsent?: boolean;
};

type StudentRow = {
  studentId: string;
  firstName: string;
  middleName?: string | null;
  surname: string;
  firstNameGu?: string | null;
  middleNameGu?: string | null;
  surnameGu?: string | null;
  fatherName?: string | null;
  fatherNameGu?: string | null;
  rollNumber?: string | null;
  subjectMarks: SubjectMark[];
};

function sortStudentsByRoll(list: StudentRow[]): StudentRow[] {
  return [...list].sort((a, b) => compareRollNumbers(a.rollNumber, b.rollNumber));
}

const GRADE_OPTIONS = ["A", "B", "C", "D", "E", ""];

export default function TermMarksPage() {
  const t = useT();
  const searchParams = useSearchParams();
  const classIdParam = searchParams.get("classId") || "";
  const termParam = (searchParams.get("term") || "mid1") as ExamTermKey;

  const [classes, setClasses] = useState<Array<{
    id: string;
    name: string;
    standard: string;
    section: string;
    isHomeroom?: boolean;
    canEnterMarks?: boolean;
    subjects?: string[];
  }>>([]);
  const [classId, setClassId] = useState(classIdParam);
  const [term, setTerm] = useState<ExamTermKey>(termParam);
  const [data, setData] = useState<{
    class: { id: string; name: string; standard: string; section: string };
    exam: { id: string };
    term: {
      key: ExamTermKey;
      labelEn: string;
      labelGu: string;
      role: "component" | "final";
      maxMarks: number;
      internalMax?: number;
      totalMax?: number;
      passMarks?: number;
      computerOutOf?: number;
      marksDisplay?: MarksDisplayMode;
      published: boolean;
      locked: boolean;
    };
    termMeta: { midExamCount: 1 | 2 | 3 };
    students: StudentRow[];
    completion: { percent: number; complete: number; total: number };
    editable: boolean;
  } | null>(null);
  const [rows, setRows] = useState<StudentRow[]>([]);
  /** Marks view filter: total = entry jaisa; baki sirf dekhne ke liye */
  const [marksView, setMarksView] = useState<
    "total" | "split" | "paper" | "internal"
  >("total");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    fetch(`/api/classes?academicYear=${DEFAULT_ACADEMIC_YEAR}`)
      .then((r) => r.json())
      .then((d) => {
        const list = (d.classes || []).filter(
          (c: { canEnterMarks?: boolean }) => c.canEnterMarks !== false,
        );
        setClasses(list);
        if (!classIdParam && !classId && list.length) {
          const fallback =
            d.defaultClassId ||
            list.find((c: { isHomeroom?: boolean }) => c.isHomeroom)?.id ||
            list[0].id;
          if (fallback) setClassId(fallback);
        }
      })
      .catch(() => setClasses([]));
  }, []);

  const load = useCallback(() => {
    if (!classId) return;
    setLoading(true);
    setMessage(null);
    fetch(`/api/results/term-marks?classId=${classId}&term=${term}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.error) {
          setMessage({ type: "err", text: d.error });
          setData(null);
          return;
        }
        setData(d);
        setRows(sortStudentsByRoll(JSON.parse(JSON.stringify(d.students || []))));
      })
      .catch(() => setMessage({ type: "err", text: t("examTerms.loadError") }))
      .finally(() => setLoading(false));
  }, [classId, term, t]);

  useEffect(() => {
    if (classId) load();
  }, [classId, term, load]);

  useEffect(() => {
    if (classIdParam) setClassId(classIdParam);
    if (termParam) setTerm(termParam);
  }, [classIdParam, termParam]);

  const numericSubjects = useMemo(() => {
    if (!rows.length) return [];
    return rows[0].subjectMarks.filter((s) => s.subjectType === "numeric");
  }, [rows]);

  const marksDisplay: MarksDisplayMode =
    data?.term.marksDisplay === "total" ||
    data?.term.marksDisplay === "paper" ||
    data?.term.marksDisplay === "split"
      ? data.term.marksDisplay
      : (data?.term.internalMax ?? 0) > 0
        ? "split"
        : "paper";
  const hasInternal =
    marksDisplay === "split" && (data?.term.internalMax ?? 0) > 0;
  const entryAsTotal = marksDisplay === "total";
  const paperOutOf = entryAsTotal
    ? Math.max(
        0,
        Number(data?.term.totalMax) ||
          (Number(data?.term.maxMarks) || 0) +
            (Number(data?.term.internalMax) || 0),
      )
    : (data?.term.maxMarks ?? 0);

  /** Focus a marks input by student row / subject col / paper|internal. */
  const focusMarksCell = useCallback(
    (row: number, col: number, field: "paper" | "internal") => {
      const maxRow = rows.length - 1;
      const maxCol = numericSubjects.length - 1;
      if (maxRow < 0 || maxCol < 0) return;
      const r = Math.max(0, Math.min(maxRow, row));
      let c = Math.max(0, Math.min(maxCol, col));
      let f: "paper" | "internal" = field;
      if (f === "internal" && !hasInternal) f = "paper";
      const el = document.querySelector<HTMLInputElement>(
        `input[data-marks-cell="${r}-${c}-${f}"]`,
      );
      if (!el || el.disabled) return false;
      el.focus();
      el.select();
      return true;
    },
    [rows.length, numericSubjects.length, hasInternal],
  );

  /** Round to nearest whole mark (15.5 → 16). Empty stays empty. */
  const roundMark = (value: string | number | null | undefined): number | null => {
    if (value === "" || value == null) return null;
    const num = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(num)) return null;
    return Math.round(num);
  };

  /** True when marks are below 0 or above allowed max. */
  const isOutOfMax = (value: number | null | undefined, max: number): boolean => {
    if (value == null || !Number.isFinite(value)) return false;
    return value < 0 || value > max;
  };

  const outOfMaxCount = useMemo(() => {
    if (!data) return 0;
    const internalMax = hasInternal ? data.term.internalMax ?? 0 : 0;
    let n = 0;
    for (const st of rows) {
      for (const sub of st.subjectMarks) {
        if (sub.subjectType !== "numeric" || sub.isAbsent) continue;
        const subMax = sub.paperMax ?? paperOutOf;
        if (isOutOfMax(sub.termValue, subMax)) n++;
        if (internalMax > 0 && isOutOfMax(sub.internalValue ?? null, internalMax)) {
          n++;
        }
      }
    }
    return n;
  }, [rows, data, paperOutOf, hasInternal]);

  const updateCell = (
    studentIdx: number,
    subjectCode: string,
    field: "termValue" | "internalValue",
    value: string,
  ) => {
    setRows((prev) => {
      const next = JSON.parse(JSON.stringify(prev)) as StudentRow[];
      const sub = next[studentIdx].subjectMarks.find((s) => s.subjectCode === subjectCode);
      if (!sub) return prev;
      if (value === "") {
        sub[field] = null;
        return next;
      }
      sub.isAbsent = false;
      sub[field] = roundMark(value);
      return next;
    });
  };

  const handleMarksKeyDown = useCallback(
    (
      e: KeyboardEvent<HTMLInputElement>,
      row: number,
      col: number,
      field: "paper" | "internal",
    ) => {
      const maxRow = rows.length - 1;
      const maxCol = numericSubjects.length - 1;
      const input = e.currentTarget;
      const key = e.key;

      const moveVertical = (delta: number) => {
        e.preventDefault();
        let next = row + delta;
        while (next >= 0 && next <= maxRow) {
          if (focusMarksCell(next, col, field)) return;
          next += delta;
        }
      };

      const moveHorizontal = (delta: number) => {
        e.preventDefault();
        // Walk paper → internal → next subject paper (row-major)
        type Slot = { r: number; c: number; f: "paper" | "internal" };
        const slots: Slot[] = [];
        for (let r = 0; r <= maxRow; r++) {
          for (let c = 0; c <= maxCol; c++) {
            slots.push({ r, c, f: "paper" });
            if (hasInternal) slots.push({ r, c, f: "internal" });
          }
        }
        const idx = slots.findIndex((s) => s.r === row && s.c === col && s.f === field);
        if (idx < 0) return;
        for (let step = idx + delta; step >= 0 && step < slots.length; step += delta) {
          const next = slots[step];
          if (focusMarksCell(next.r, next.c, next.f)) return;
        }
      };

      if (key === "Enter") {
        const code = numericSubjects[col]?.subjectCode;
        if (code) {
          updateCell(
            row,
            code,
            field === "paper" ? "termValue" : "internalValue",
            input.value,
          );
        }
        moveVertical(e.shiftKey ? -1 : 1);
        return;
      }
      if (key === "Tab") {
        moveHorizontal(e.shiftKey ? -1 : 1);
        return;
      }
      if (key === "ArrowDown") {
        moveVertical(1);
        return;
      }
      if (key === "ArrowUp") {
        moveVertical(-1);
        return;
      }

      // number inputs often report null selection — treat as navigable
      const start = input.selectionStart;
      const end = input.selectionEnd;
      const noCaret = start == null || end == null;
      const fullySelected = noCaret || (start === 0 && end === input.value.length);
      if (key === "ArrowRight") {
        if (fullySelected || start === input.value.length) {
          moveHorizontal(1);
        }
        return;
      }
      if (key === "ArrowLeft") {
        if (fullySelected || start === 0) {
          moveHorizontal(-1);
        }
      }
    },
    [rows.length, numericSubjects, hasInternal, focusMarksCell],
  );

  const setAbsent = (studentIdx: number, subjectCode: string, absent: boolean) => {
    setRows((prev) => {
      const next = JSON.parse(JSON.stringify(prev)) as StudentRow[];
      const sub = next[studentIdx].subjectMarks.find((s) => s.subjectCode === subjectCode);
      if (!sub) return prev;
      sub.isAbsent = absent;
      if (absent) {
        sub.termValue = null;
        sub.internalValue = null;
      }
      return next;
    });
  };

  const updateGrade = (studentIdx: number, subjectCode: string, value: string) => {
    setRows((prev) => {
      const next = JSON.parse(JSON.stringify(prev)) as StudentRow[];
      const sub = next[studentIdx].subjectMarks.find((s) => s.subjectCode === subjectCode);
      if (sub) sub.letterGrade = value || null;
      return next;
    });
  };

  const save = async () => {
    if (!data?.exam?.id || !classId) return;
    if (outOfMaxCount > 0) {
      setMessage({
        type: "err",
        text: `Out of max: ${outOfMaxCount} red box(es) — fix marks before save`,
      });
      return;
    }
    setSaving(true);
    setMessage(null);
    const res = await fetch("/api/results/term-marks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_marks",
        examId: data.exam.id,
        classId,
        term,
        students: rows.map((st) => ({
          studentId: st.studentId,
          subjectMarks: st.subjectMarks.map((sub) => ({
            ...sub,
            termValue: sub.isAbsent ? null : roundMark(sub.termValue),
            internalValue: sub.isAbsent ? null : roundMark(sub.internalValue ?? null),
            isAbsent: Boolean(sub.isAbsent),
          })),
        })),
      }),
    });
    const payload = await res.json();
    setSaving(false);
    if (!res.ok) {
      setMessage({ type: "err", text: payload.error || t("examTerms.saveFailed") });
      return;
    }
    setMessage({ type: "ok", text: t("examTerms.saved") });
    load();
  };

  const termOptions = useMemo(() => {
    const list = (data?.termMeta as { terms?: Array<{ key: string; labelEn: string }> } | undefined)
      ?.terms;
    if (Array.isArray(list) && list.length) {
      return list.map((term) => ({ value: term.key, label: term.labelEn }));
    }
    const count = data?.termMeta?.midExamCount ?? 2;
    const opts: { value: string; label: string }[] = [
      { value: "mid1", label: t("examTerms.mid1") },
    ];
    if (count >= 2) opts.push({ value: "mid2", label: t("examTerms.mid2") });
    if (count >= 3) opts.push({ value: "mid3", label: t("examTerms.mid3") });
    opts.push({ value: "final", label: t("examTerms.final") });
    return opts;
  }, [data, t]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link href={classId ? `/results/class/${classId}` : "/results"}>
            <Button variant="outline" size="sm"><ArrowLeft className="h-4 w-4" /></Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{t("examTerms.marksEntryTitle")}</h1>
            <p className="text-slate-500 text-sm mt-1">{t("examTerms.marksEntrySubtitle")}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {data && (
            <>
              <Link href={`/results/attendance?classId=${data.class.id}&term=${data.term.key}`}>
                <Button size="lg" variant="outline" className="gap-2 border-cyan-300 text-cyan-900 hover:bg-cyan-50">
                  પરીક્ષા મુજબ હાજરી
                </Button>
              </Link>
              <Link href={`/results/gun-patrak?classId=${data.class.id}&term=${data.term.key}`}>
                <Button size="lg" variant="outline" className="gap-2">
                  <Printer className="h-4 w-4" />
                  {t("results.gunPatrakTitle")}
                </Button>
              </Link>
            </>
          )}
          {data &&
            ((["11", "12"].includes(data.class.standard) &&
              data.term.role === "component") ||
              ["9", "10"].includes(data.class.standard.replace(/^0+/, ""))) && (
              <Link
                href={`/results/print?examId=${data.exam.id}&classId=${data.class.id}&term=${data.term.key}&mode=all`}
              >
                <Button size="lg" variant="outline" className="gap-2">
                  <Printer className="h-4 w-4" />
                  પરિણામ પત્રક પ્રિન્ટ
                </Button>
              </Link>
            )}
          {data?.editable && (
            <Button
              onClick={save}
              disabled={saving || outOfMaxCount > 0}
              size="lg"
              className="gap-2"
            >
              {saving ? <Spinner size="sm" /> : <Save className="h-4 w-4" />}
              {saving ? t("results.save") + "..." : t("results.save")}
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="p-4 flex flex-wrap gap-4 items-end">
          <div className="min-w-[200px] flex-1">
            <Select
              label={t("examTerms.selectClass")}
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              options={classes.map((c) => ({
                value: c.id,
                label: [
                  `${c.name} (${c.section})`,
                  c.isHomeroom ? t("teacherPortal.homeroomBadge") : "",
                  (c.subjects || []).join(", "),
                ]
                  .filter(Boolean)
                  .join(" · "),
              }))}
            />
          </div>
          <div className="min-w-[160px]">
            <Select
              label={t("examTerms.selectExam")}
              value={term}
              onChange={(e) => setTerm(e.target.value as ExamTermKey)}
              options={termOptions}
              emptyLabel=""
            />
          </div>
        </CardContent>
      </Card>

      {classId && (() => {
        const selected = classes.find((c) => c.id === classId);
        if (!selected?.subjects?.length) return null;
        return (
          <p className="text-sm text-slate-600">
            {t("teacherPortal.yourSubjects", { subjects: selected.subjects.join(", ") })}
          </p>
        );
      })()}

      {message && (
        <div className={cn(
          "flex items-center gap-2 rounded-lg p-3 text-sm",
          message.type === "ok" ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-red-50 text-red-800 border border-red-200"
        )}>
          {message.type === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {message.text}
        </div>
      )}

      {data?.term?.published && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {t("examTerms.publishedReadonly")}
        </div>
      )}

      {loading ? (
        <PageLoader />
      ) : !classId ? (
        <Card><CardContent className="p-12 text-center text-slate-500">{t("examTerms.selectClassFirst")}</CardContent></Card>
      ) : data && rows.length > 0 && numericSubjects.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center text-slate-500">
            {t("teacherPortal.noAssignedSubjects")}
          </CardContent>
        </Card>
      ) : data && rows.length > 0 ? (
        <>
          <div className="flex flex-wrap gap-3 text-sm">
            <span className="bg-slate-100 px-3 py-1 rounded-full">{data.class.name}</span>
            <span className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full">{data.term.labelEn}</span>
            <span className="bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full">
              {data.completion.complete}/{data.completion.total} {t("examTerms.complete")}
            </span>
            {paperOutOf > 0 && (
              <span className="bg-amber-100 text-amber-900 px-3 py-1 rounded-full font-medium">
                {t("examsHub.passPreview", {
                  pass: data.term.passMarks ?? Math.ceil(paperOutOf * 0.33 - 1e-9),
                  total: paperOutOf,
                })}
              </span>
            )}
            {hasInternal ? (
              <span className="text-slate-500">
                {t("examsHub.paperTeacherTotal", {
                  paper: data.term.maxMarks,
                  internal: data.term.internalMax ?? 0,
                  total:
                    data.term.totalMax ??
                    data.term.maxMarks + (data.term.internalMax ?? 0),
                })}
              </span>
            ) : entryAsTotal ? (
              <span className="text-slate-500">
                {t("examsHub.marksDisplayTotalPreview", { total: paperOutOf })}
              </span>
            ) : null}
          </div>

          {(() => {
            const showMarksFilter =
              hasInternal ||
              rows.some((st) =>
                st.subjectMarks.some(
                  (s) => s.internalRawValue != null || s.internalValue != null,
                ),
              );
            if (!showMarksFilter) return null;
            const opts = [
              { id: "total", label: "કુલ (Total)", hint: "Entry" },
              { id: "split", label: "પેપર + આંતરિક", hint: "બંને જુઓ" },
              { id: "paper", label: "ફક્ત પેપર", hint: "Paper only" },
              { id: "internal", label: "ફક્ત આંતરિક", hint: "Internal only" },
            ] as const;
            return (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-violet-200 bg-violet-50/70 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    ગુણ કેવી રીતે જોવા છે?
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    કુલ = entry (paper + internal જોડેલું) · બાકી view ફક્ત
                    જોવા માટે છે, marks બદલાશે નહીં
                  </p>
                </div>
                <div className="inline-flex flex-wrap rounded-lg border border-violet-300 bg-white p-0.5 gap-0.5">
                  {opts.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMarksView(opt.id)}
                      className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
                        marksView === opt.id
                          ? "bg-violet-700 text-white shadow-sm"
                          : "text-slate-700 hover:bg-violet-50"
                      }`}
                    >
                      {opt.label}
                      <span
                        className={`block text-[10px] font-normal ${
                          marksView === opt.id ? "text-violet-100" : "text-slate-400"
                        }`}
                      >
                        {opt.hint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t("examTerms.gridTitle")}</CardTitle>
              <p className="text-xs text-slate-500 mt-1">
                Enter ↓ · Shift+Enter ↑ · Tab → · Shift+Tab ← · Arrow keys move cells
              </p>
              <p className="text-xs text-amber-700 mt-1">{t("examTerms.absentHint")}</p>
              {outOfMaxCount > 0 && (
                <p className="text-xs text-red-600 font-medium mt-1">
                  {outOfMaxCount} cell(s) over max marks — red boxes must be fixed
                </p>
              )}
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b">
                      <th className="p-2 text-left sticky left-0 bg-slate-50 z-10 min-w-[48px]">#</th>
                      <th className="p-2 text-left sticky left-12 bg-slate-50 z-10 min-w-[56px]">{t("results.roll")}</th>
                      <th className="p-2 text-left sticky left-[104px] bg-slate-50 z-10 min-w-[140px]">{t("results.student")}</th>
                      {numericSubjects.map((s) => {
                        const subMax = s.paperMax ?? paperOutOf;
                        return (
                        <th key={s.subjectCode} className="p-2 text-center min-w-[88px] text-xs font-medium text-slate-600">
                          <div>{s.subjectName}</div>
                          {entryAsTotal ? (
                            <div className="text-[10px] font-normal text-emerald-600">
                              /{subMax}
                            </div>
                          ) : (
                            <>
                              <div className="text-[10px] text-blue-500 font-normal">
                                {t("examsHub.paperShort")} /{subMax}
                              </div>
                              {hasInternal && (
                                <div className="text-[10px] text-violet-500">
                                  {t("examsHub.teacherShort")} /{data.term.internalMax}
                                </div>
                              )}
                            </>
                          )}
                        </th>
                        );
                      })}
                      <th className="p-2 text-center min-w-[92px] text-xs font-semibold text-[#0f294a] bg-slate-100/80">
                        <div>કુલ ગુણ</div>
                        <div className="text-[10px] font-normal text-slate-500">Total &amp; %</div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((st, i) => {
                      const stuNumeric = st.subjectMarks.filter((s) => s.subjectType === "numeric");
                      let stuObt = 0;
                      let stuMax = 0;
                      for (const sub of stuNumeric) {
                        const pMax = sub.paperMax ?? paperOutOf;
                        const iMax = hasInternal ? (data.term.internalMax ?? 0) : 0;
                        stuMax += pMax + iMax;
                        if (!sub.isAbsent) {
                          stuObt += Number(sub.termValue || 0) + Number(sub.internalValue || 0);
                        }
                      }
                      const stuPct = stuMax > 0 ? Math.round((stuObt / stuMax) * 1000) / 10 : 0;
                      return (
                      <tr key={st.studentId} className="border-b hover:bg-blue-50/30">
                        <td className="p-2 sticky left-0 bg-white text-slate-400">{i + 1}</td>
                        <td className="p-2 sticky left-12 bg-white font-mono text-xs">{st.rollNumber || "—"}</td>
                        <td className="p-2 sticky left-[104px] bg-white font-medium whitespace-nowrap font-gujarati">
                          {studentFullNameGu(st)}
                        </td>
                        {stuNumeric.map((sub, colIdx) => {
                          const subMax = sub.paperMax ?? paperOutOf;
                          const paperInvalid = isOutOfMax(sub.termValue, subMax);
                          const internalInvalid = isOutOfMax(
                            sub.internalValue ?? null,
                            data.term.internalMax ?? 0,
                          );
                          const combinedSub =
                            !sub.isAbsent && (sub.termValue != null || sub.internalValue != null)
                              ? Number(sub.termValue || 0) + Number(sub.internalValue || 0)
                              : null;
                          const paperRaw = sub.isAbsent
                            ? null
                            : (sub.paperValue ?? sub.termValue);
                          const internalRaw = sub.isAbsent
                            ? null
                            : (sub.internalRawValue ?? sub.internalValue ?? null);
                          const viewCombined =
                            paperRaw == null && internalRaw == null
                              ? null
                              : Number(paperRaw || 0) + Number(internalRaw || 0);
                          return (
                          <td key={sub.subjectCode} className={cn("p-1 text-center align-top", sub.isAbsent && "bg-amber-50")}>
                            <div className="flex flex-col gap-1 items-center">
                              {marksView !== "total" ? (
                                <div className="flex min-h-8 flex-col items-center justify-center gap-1 py-0.5">
                                  {sub.isAbsent ? (
                                    <span className="text-xs font-bold text-amber-700">AB</span>
                                  ) : marksView === "paper" ? (
                                    <span className="inline-flex min-w-16 items-center justify-center rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-sm font-bold tabular-nums text-blue-900">
                                      {paperRaw ?? "—"}
                                    </span>
                                  ) : marksView === "internal" ? (
                                    <span className="inline-flex min-w-16 items-center justify-center rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-sm font-bold tabular-nums text-violet-900">
                                      {internalRaw ?? "—"}
                                    </span>
                                  ) : (
                                    <>
                                      <span className="inline-flex min-w-16 items-center justify-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-bold tabular-nums text-blue-900">
                                        પેપર: {paperRaw ?? "—"}
                                      </span>
                                      <span className="inline-flex min-w-16 items-center justify-center rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-bold tabular-nums text-violet-900">
                                        આંતરિક: {internalRaw ?? "—"}
                                      </span>
                                      {viewCombined != null && (
                                        <span className="text-[10px] font-bold tabular-nums text-emerald-700">
                                          = {viewCombined}
                                        </span>
                                      )}
                                    </>
                                  )}
                                </div>
                              ) : (
                              <>
                              <input
                                type="number"
                                min={0}
                                max={subMax}
                                step={1}
                                disabled={!data.editable || Boolean(sub.isAbsent)}
                                data-marks-cell={`${i}-${colIdx}-paper`}
                                aria-invalid={paperInvalid}
                                title={
                                  paperInvalid
                                    ? `Max ${subMax}`
                                    : undefined
                                }
                                placeholder={sub.isAbsent ? t("examTerms.absentShort") : undefined}
                                value={sub.termValue ?? ""}
                                onChange={(e) => updateCell(i, sub.subjectCode, "termValue", e.target.value)}
                                onBlur={(e) => updateCell(i, sub.subjectCode, "termValue", e.target.value)}
                                onFocus={(e) => e.currentTarget.select()}
                                onKeyDown={(e) => handleMarksKeyDown(e, i, colIdx, "paper")}
                                className={cn(
                                  "w-16 h-8 text-center text-sm rounded-md disabled:bg-slate-50",
                                  paperInvalid
                                    ? "border-2 border-red-500 bg-red-50 text-red-700 focus:border-red-600 focus:ring-2 focus:ring-red-200"
                                    : "border border-slate-200 focus:border-blue-400 focus:ring-1 focus:ring-blue-200",
                                )}
                              />
                              {hasInternal && (
                                <input
                                  type="number"
                                  min={0}
                                  max={data.term.internalMax ?? 20}
                                  step={1}
                                  disabled={!data.editable || Boolean(sub.isAbsent)}
                                  data-marks-cell={`${i}-${colIdx}-internal`}
                                  aria-invalid={internalInvalid}
                                  title={
                                    internalInvalid
                                      ? `Max ${data.term.internalMax}`
                                      : undefined
                                  }
                                  value={sub.internalValue ?? ""}
                                  onChange={(e) => updateCell(i, sub.subjectCode, "internalValue", e.target.value)}
                                  onBlur={(e) => updateCell(i, sub.subjectCode, "internalValue", e.target.value)}
                                  onFocus={(e) => e.currentTarget.select()}
                                  onKeyDown={(e) => handleMarksKeyDown(e, i, colIdx, "internal")}
                                  className={cn(
                                    "w-16 h-7 text-center text-xs rounded-md disabled:bg-slate-50",
                                    internalInvalid
                                      ? "border-2 border-red-500 bg-red-50 text-red-700 focus:border-red-600 focus:ring-2 focus:ring-red-200"
                                      : "border border-violet-200 focus:border-violet-400",
                                  )}
                                  placeholder={t("examsHub.teacherShort")}
                                />
                              )}
                              {hasInternal && combinedSub != null && (
                                <span className="inline-flex items-center rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 tabular-nums">
                                  ={combinedSub}/{subMax + (data.term.internalMax ?? 0)}
                                </span>
                              )}
                              {!hasInternal && internalRaw != null && paperRaw != null && (
                                <span className="text-[10px] font-semibold tabular-nums text-slate-500">
                                  પેપર {paperRaw} + આંતરિક {internalRaw}
                                </span>
                              )}
                              </>
                              )}
                              <label
                                className={cn(
                                  "inline-flex items-center gap-1 text-[10px] font-bold leading-none select-none",
                                  sub.isAbsent ? "text-amber-700" : "text-slate-400",
                                  !data.editable && "opacity-60",
                                )}
                                title={t("examTerms.absent")}
                              >
                                <input
                                  type="checkbox"
                                  className="h-3.5 w-3.5 accent-amber-600"
                                  checked={Boolean(sub.isAbsent)}
                                  disabled={!data.editable}
                                  aria-label={t("examTerms.absent")}
                                  onChange={(e) => setAbsent(i, sub.subjectCode, e.target.checked)}
                                />
                                {t("examTerms.absentShort")}
                              </label>
                            </div>
                          </td>
                          );
                        })}
                        <td className="p-2 text-center bg-slate-50/70 tabular-nums">
                          <div className="text-xs font-extrabold text-[#0f294a]">
                            {stuObt}/{stuMax}
                          </div>
                          <div className="text-[10px] font-semibold text-slate-500">
                            {stuPct}%
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      ) : data ? (
        <Card><CardContent className="p-12 text-center text-slate-500">{t("results.noStudentsInClass")}</CardContent></Card>
      ) : null}
    </div>
  );
}
