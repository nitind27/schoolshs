"use client";

import { Spinner, PageLoader } from "@/components/ui/loader";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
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
  Search,
  Users,
  TrendingUp,
  Trophy,
  Sparkles,
  ClipboardCheck,
  Clock,
} from "lucide-react";
import { useT } from "@/i18n/locale-provider";
import { DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";
import { compareRollNumbers } from "@/lib/attendance";
import type { ExamTermKey, MarksDisplayMode } from "@/lib/results/exam-terms";
import { requiredMarksForTotal } from "@/lib/results/exam-rules";
import {
  UPPER_PRIMARY_404_PASS_OUT_OF_100,
  UPPER_PRIMARY_404_TOTALS,
  isUpperPrimary404Standard,
  pragatiPercent,
  upperPrimary404SessionCountsSubject,
  upperPrimary404SessionForTerm,
} from "@/lib/results/pragati-patrak";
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
    schoolCode?: string;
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
  /** Grid search + row filter (entry indices safe rakhine) */
  const [studentQuery, setStudentQuery] = useState("");
  const [rowFilter, setRowFilter] = useState<
    "all" | "pending" | "complete" | "absent" | "fail"
  >("all");
  const displayCountRef = useRef(0);
  /** Kay subject column ma marks nakhay chhe — header/cells highlight mate */
  const [activeCol, setActiveCol] = useState<number | null>(null);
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
      const maxRow = displayCountRef.current - 1;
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
    [numericSubjects.length, hasInternal],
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

  const isUpper404 = isUpperPrimary404Standard(
    data?.schoolCode,
    data?.class?.standard,
  );
  const session404 = data?.term
    ? upperPrimary404SessionForTerm(data.term)
    : "sem1";

  /** Per-student total / % / complete / pass-fail (grid + KPI mate ek j source) */
  const studentStatusOf = useCallback(
    (st: StudentRow) => {
      const allNumeric = st.subjectMarks.filter((s) => s.subjectType === "numeric");
      const numeric = isUpper404
        ? allNumeric.filter((s) =>
            upperPrimary404SessionCountsSubject(s.subjectCode, s.subjectName, session404),
          )
        : allNumeric;
      let obtained = 0;
      let max = 0;
      let filled = 0;
      let failedSubjects = 0;
      let hasAbsent = false;
      for (const sub of numeric) {
        const pMax = sub.paperMax ?? paperOutOf;
        const iMax = hasInternal ? (data?.term.internalMax ?? 0) : 0;
        const subTotalMax = pMax + iMax;
        max += subTotalMax;
        if (sub.isAbsent) {
          hasAbsent = true;
          filled += 1;
          failedSubjects += 1;
          continue;
        }
        if (sub.termValue == null && sub.internalValue == null) continue;
        filled += 1;
        const got = Number(sub.termValue || 0) + Number(sub.internalValue || 0);
        obtained += got;
        // Pass rule: 24261004404 Std 6-8 → 33/100; otherwise term pass or 33%
        const passNeed = isUpper404
          ? Math.round((UPPER_PRIMARY_404_PASS_OUT_OF_100 / 100) * subTotalMax)
          : !hasInternal &&
              data?.term.passMarks != null &&
              Number(data.term.passMarks) > 0
            ? Number(data.term.passMarks)
            : requiredMarksForTotal(subTotalMax);
        if (got < passNeed) failedSubjects += 1;
      }
      if (isUpper404) {
        max = UPPER_PRIMARY_404_TOTALS[session404];
      }
      const complete = numeric.length > 0 && filled >= numeric.length;
      const pct = isUpper404
        ? (filled > 0 ? pragatiPercent(obtained, max) ?? 0 : 0)
        : max > 0
          ? Math.round((obtained / max) * 1000) / 10
          : 0;
      const overallFail = isUpper404 && pct + 1e-9 < UPPER_PRIMARY_404_PASS_OUT_OF_100;
      return {
        obtained,
        max,
        pct,
        complete,
        hasAbsent,
        failedSubjects,
        status: !complete
          ? ("pending" as const)
          : failedSubjects > 0 || overallFail
            ? ("fail" as const)
            : ("pass" as const),
      };
    },
    [data, hasInternal, isUpper404, paperOutOf, session404],
  );

  const displayRows = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    const list = rows
      .map((st, idx) => ({ st, idx, info: studentStatusOf(st) }))
      .filter(({ st, info }) => {
        if (rowFilter === "pending" && info.complete) return false;
        if (rowFilter === "complete" && !info.complete) return false;
        if (rowFilter === "absent" && !info.hasAbsent) return false;
        if (rowFilter === "fail" && info.status !== "fail") return false;
        if (!q) return true;
        const nameGu = studentFullNameGu(st).toLowerCase();
        const nameEn =
          `${st.surname || ""} ${st.firstName || ""} ${st.middleName || ""}`.toLowerCase();
        return (
          nameGu.includes(q) ||
          nameEn.includes(q) ||
          String(st.rollNumber || "").includes(q)
        );
      });
    return list;
  }, [rows, studentQuery, rowFilter, studentStatusOf]);

  displayCountRef.current = displayRows.length;

  const gridStats = useMemo(() => {
    let complete = 0;
    let absentStudents = 0;
    let failStudents = 0;
    let pctSum = 0;
    let pctCount = 0;
    let topPct = 0;
    for (const st of rows) {
      const info = studentStatusOf(st);
      if (info.complete) complete += 1;
      if (info.hasAbsent) absentStudents += 1;
      if (info.status === "fail") failStudents += 1;
      if (info.max > 0 && (info.obtained > 0 || info.complete)) {
        pctSum += info.pct;
        pctCount += 1;
        if (info.pct > topPct) topPct = info.pct;
      }
    }
    return {
      total: rows.length,
      complete,
      pending: rows.length - complete,
      absentStudents,
      failStudents,
      avgPct: pctCount ? Math.round((pctSum / pctCount) * 10) / 10 : 0,
      topPct: Math.round(topPct * 10) / 10,
    };
  }, [rows, studentStatusOf]);

  /** Subject-wise ketla students na marks bharaya (header progress mate) */
  const subjectFill = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of numericSubjects) {
      let filled = 0;
      for (const st of rows) {
        const sub = st.subjectMarks.find((x) => x.subjectCode === s.subjectCode);
        if (sub && (sub.isAbsent || sub.termValue != null || sub.internalValue != null)) {
          filled += 1;
        }
      }
      map.set(s.subjectCode, filled);
    }
    return map;
  }, [rows, numericSubjects]);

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
      origRow?: number,
    ) => {
      const maxRow = displayCountRef.current - 1;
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
            origRow ?? row,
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
    [numericSubjects, hasInternal, focusMarksCell],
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
    <div className="space-y-4 sm:space-y-5">
      {/* ── Premium hero header ── */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#16264a] via-[#1d3563] to-[#2f5599] p-4 text-white shadow-lg sm:p-5">
        <div className="pointer-events-none absolute -right-10 -top-16 h-52 w-52 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 left-1/3 h-44 w-44 rounded-full bg-amber-300/20 blur-2xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <Link href={classId ? `/results/class/${classId}` : "/results"}>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0 border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
                <h1 className="text-lg font-bold tracking-tight sm:text-xl">
                  {t("examTerms.marksEntryTitle")}
                </h1>
                {data && (
                  <span className="rounded-full bg-amber-400/90 px-2.5 py-0.5 text-[11px] font-bold text-amber-950">
                    {data.term.labelGu || data.term.labelEn}
                  </span>
                )}
                {data && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      data.term.published
                        ? "bg-emerald-400/90 text-emerald-950"
                        : "bg-white/20 text-white"
                    }`}
                  >
                    {data.term.published ? "પ્રકાશિત" : "ડ્રાફ્ટ"}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-blue-100 sm:text-sm">
                {data
                  ? `${data.class.name} · સેક્શન ${data.class.section || "-"}`
                  : t("examTerms.marksEntrySubtitle")}
              </p>
              {data && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  <span className="rounded-full bg-white/15 px-2.5 py-1 ring-1 ring-white/20">
                    👥 {gridStats.total} વિદ્યાર્થી
                  </span>
                  <span className="rounded-full bg-emerald-400/25 px-2.5 py-1 ring-1 ring-emerald-200/30">
                    ✅ પૂર્ણ {gridStats.complete}
                  </span>
                  <span className="rounded-full bg-amber-400/25 px-2.5 py-1 ring-1 ring-amber-200/30">
                    ⏳ બાકી {gridStats.pending}
                  </span>
                  {gridStats.avgPct > 0 && (
                    <span className="rounded-full bg-white/15 px-2.5 py-1 ring-1 ring-white/20">
                      📊 સરેરાશ {gridStats.avgPct}%
                    </span>
                  )}
                  {outOfMaxCount > 0 && (
                    <span className="rounded-full bg-red-500/80 px-2.5 py-1 ring-1 ring-red-200/40">
                      ⚠️ {outOfMaxCount} ગુણ મર્યાદા બહાર
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {data && (
              <>
                <Link href={`/results/attendance?classId=${data.class.id}&term=${data.term.key}`}>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-2 border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  >
                    પરીક્ષા મુજબ હાજરી
                  </Button>
                </Link>
                <Link href={`/results/gun-patrak?classId=${data.class.id}&term=${data.term.key}`}>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-2 border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  >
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
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-2 border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  >
                    <Printer className="h-4 w-4" />
                    પરિણામ પત્રક પ્રિન્ટ
                  </Button>
                </Link>
              )}
            {data?.editable && (
              <Button
                onClick={save}
                disabled={saving || outOfMaxCount > 0}
                size="sm"
                className="gap-2 bg-emerald-500 font-bold text-white shadow hover:bg-emerald-600"
              >
                {saving ? <Spinner size="sm" /> : <Save className="h-4 w-4" />}
                {saving ? t("results.save") + "..." : t("results.save")}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* ── KPI cards ── */}
      {data && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {[
            {
              icon: Users,
              label: "કુલ વિદ્યાર્થી",
              value: String(gridStats.total),
              sub: "વર્ગમાં",
              cls: "from-blue-500 to-indigo-600",
            },
            {
              icon: ClipboardCheck,
              label: "માર્ક્સ પૂર્ણ",
              value: String(gridStats.complete),
              sub:
                gridStats.total > 0
                  ? `${Math.round((gridStats.complete / gridStats.total) * 100)}% પૂર્ણ`
                  : "—",
              cls: "from-emerald-500 to-teal-600",
            },
            {
              icon: Clock,
              label: "બાકી છે",
              value: String(gridStats.pending),
              sub: "માર્ક્સ બાકી",
              cls: "from-amber-500 to-orange-600",
            },
            {
              icon: AlertCircle,
              label: "નાપાસ (પૂર્ણમાં)",
              value: String(gridStats.failStudents),
              sub: "કોઈ વિષયમાં",
              cls: "from-rose-500 to-red-600",
            },
            {
              icon: TrendingUp,
              label: "વર્ગ સરેરાશ",
              value: gridStats.avgPct > 0 ? `${gridStats.avgPct}%` : "—",
              sub: "સરેરાશ ટકા",
              cls: "from-violet-500 to-purple-600",
            },
            {
              icon: Trophy,
              label: "સૌથી વધુ",
              value: gridStats.topPct > 0 ? `${gridStats.topPct}%` : "—",
              sub: "ટોપર ટકા",
              cls: "from-amber-400 to-yellow-600",
            },
          ].map((k) => (
            <div
              key={k.label}
              className="rounded-xl border bg-card p-3 shadow-sm transition hover:shadow-md"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow ${k.cls}`}
                >
                  <k.icon className="h-4 w-4" />
                </span>
                <span className="text-[11px] font-medium leading-tight text-muted-foreground">
                  {k.label}
                </span>
              </div>
              <p className="mt-1.5 text-xl font-extrabold leading-none tabular-nums">
                {k.value}
              </p>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">
                {k.sub}
              </p>
            </div>
          ))}
        </div>
      )}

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
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-full bg-[#16264a] px-3 py-1 font-semibold text-white shadow-sm">{data.class.name}</span>
            <span className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full font-medium">{data.term.labelGu || data.term.labelEn}</span>
            <span className="bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full font-medium">
              ✅ {data.completion.complete}/{data.completion.total} {t("examTerms.complete")}
            </span>
            {paperOutOf > 0 && (
              <span className="bg-amber-100 text-amber-900 px-3 py-1 rounded-full font-medium">
                {t("examsHub.passPreview", {
                  pass: data.term.passMarks ?? requiredMarksForTotal(paperOutOf),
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

          <Card className="overflow-hidden shadow-sm">
            <CardHeader className="space-y-3 border-b bg-gradient-to-r from-slate-50 to-blue-50/60 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base font-bold text-[#16264a]">
                  {t("examTerms.gridTitle")}
                </CardTitle>
                <span className="rounded-full bg-[#16264a] px-2.5 py-0.5 text-[11px] font-bold text-white">
                  {displayRows.length}/{rows.length} વિદ્યાર્થી દેખાય છે
                </span>
              </div>
              {/* Progress bar */}
              <div>
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>
                    પૂર્ણતા: {gridStats.complete}/{gridStats.total}
                  </span>
                  <span>
                    {gridStats.total > 0
                      ? Math.round((gridStats.complete / gridStats.total) * 100)
                      : 0}
                    %
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                    style={{
                      width: `${
                        gridStats.total > 0
                          ? (gridStats.complete / gridStats.total) * 100
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
              {/* Search + row filters */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                    placeholder="નામ / રોલ નંબર શોધો…"
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: "all", label: "બધા" },
                      { id: "pending", label: "બાકી છે" },
                      { id: "complete", label: "પૂર્ણ" },
                      { id: "fail", label: "નાપાસ" },
                      { id: "absent", label: "AB વાળા" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setRowFilter(f.id)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        rowFilter === f.id
                          ? "bg-[#16264a] text-white shadow"
                          : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs text-slate-500">
                ⌨️ Enter ↓ · Shift+Enter ↑ · Tab → · Shift+Tab ← · Arrow keys move cells
              </p>
              <p className="text-xs text-amber-700">{t("examTerms.absentHint")}</p>
              {outOfMaxCount > 0 && (
                <p className="text-xs font-medium text-red-600">
                  ⚠️ {outOfMaxCount} cell(s) over max marks — red boxes must be fixed
                </p>
              )}
            </CardHeader>
            <CardContent className="p-0">
              {/* Scroll area: niche scroll karo to pan subject header upar
                  freeze rahe (kay subject ma marks nakhiye chhiye e khabar pade).
                  border-separate jaruri chhe — border-collapse ma Chrome ma
                  sticky header kaam nathi kartu. */}
              <div className="overflow-auto max-h-[calc(100dvh-230px)] min-h-[280px]">
                <table className="w-full text-sm border-separate border-spacing-0 [&_td]:border-b [&_td]:border-slate-200 [&_th]:border-b [&_th]:border-slate-200">
                  <thead>
                    <tr className="bg-slate-50 border-b">
                      <th className="p-2 text-left sticky left-0 top-0 bg-slate-50 z-30 min-w-[48px] shadow-[0_2px_6px_rgba(15,41,74,0.08)]">#</th>
                      <th className="p-2 text-left sticky left-12 top-0 bg-slate-50 z-30 min-w-[56px] shadow-[0_2px_6px_rgba(15,41,74,0.08)]">{t("results.roll")}</th>
                      <th className="p-2 text-left sticky left-[104px] top-0 bg-slate-50 z-30 min-w-[140px] shadow-[0_2px_6px_rgba(15,41,74,0.08)]">{t("results.student")}</th>
                      {numericSubjects.map((s, subIdx) => {
                        const subMax = s.paperMax ?? paperOutOf;
                        const filled = subjectFill.get(s.subjectCode) ?? 0;
                        const totalSt = rows.length;
                        const pct =
                          totalSt > 0
                            ? Math.round((filled / totalSt) * 100)
                            : 0;
                        const notCounted404 =
                          isUpper404 &&
                          !upperPrimary404SessionCountsSubject(
                            s.subjectCode,
                            s.subjectName,
                            session404,
                          );
                        return (
                        <th key={s.subjectCode} className={cn("p-2 text-center sticky top-0 z-20 shadow-[0_2px_6px_rgba(15,41,74,0.08)] min-w-[96px] text-xs font-medium text-slate-600 transition-colors", activeCol === subIdx ? "bg-blue-200/80" : "bg-slate-50")}>
                          <div className="font-semibold text-slate-700">{s.subjectName}</div>
                          {notCounted404 ? (
                            <div className="text-[10px] font-medium text-slate-400">
                              આ સત્રમાં —
                            </div>
                          ) : entryAsTotal ? (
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
                          <div
                            className={`mt-1 inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10px] font-bold tabular-nums ${
                              pct >= 100
                                ? "bg-emerald-100 text-emerald-700"
                                : pct > 0
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-slate-100 text-slate-400"
                            }`}
                            title="આ વિષયમાં કેટલા વિદ્યાર્થીના માર્ક્સ ભરાયા"
                          >
                            {filled}/{totalSt}
                          </div>
                          <div className="mx-auto mt-1 h-1 w-14 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full ${
                                pct >= 100 ? "bg-emerald-500" : "bg-amber-500"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </th>
                        );
                      })}
                      <th className="p-2 text-center sticky top-0 z-20 min-w-[92px] text-xs font-semibold text-[#0f294a] bg-slate-100 shadow-[0_2px_6px_rgba(15,41,74,0.08)]">
                        <div>કુલ ગુણ</div>
                        <div className="text-[10px] font-normal text-slate-500">Total &amp; %</div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayRows.length === 0 && (
                      <tr>
                        <td
                          colSpan={3 + numericSubjects.length + 1}
                          className="p-10 text-center text-sm text-slate-500"
                        >
                          <p className="font-semibold text-slate-700">
                            કોઈ વિદ્યાર્થી મળ્યો નહીં
                          </p>
                          <p className="mt-1 text-xs">
                            શોધ અથવા ફિલ્ટર બદલીને ફરી પ્રયત્ન કરો.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setStudentQuery("");
                              setRowFilter("all");
                            }}
                            className="mt-3 rounded-full bg-[#16264a] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#22365f]"
                          >
                            ફિલ્ટર સાફ કરો
                          </button>
                        </td>
                      </tr>
                    )}
                    {displayRows.map(({ st, idx, info }, i) => {
                      const stuNumeric = st.subjectMarks.filter((s) => s.subjectType === "numeric");
                      const stuObt = info.obtained;
                      const stuMax = info.max;
                      const stuPct = info.pct;
                      const stickyBg = i % 2 === 1 ? "bg-slate-50" : "bg-white";
                      const nameInitial = (
                        studentFullNameGu(st).trim().charAt(0) || "?"
                      ).toUpperCase();
                      return (
                      <tr
                        key={st.studentId}
                        className={cn(
                          "border-b transition-colors hover:bg-blue-50/50",
                          i % 2 === 1 && "bg-slate-50/60",
                        )}
                      >
                        <td className={cn("p-2 sticky left-0 z-10 text-slate-400", stickyBg)}>{i + 1}</td>
                        <td className={cn("p-2 sticky left-12 z-10 font-mono text-xs", stickyBg)}>{st.rollNumber || "—"}</td>
                        <td className={cn("p-2 sticky left-[104px] z-10 font-medium whitespace-nowrap font-gujarati", stickyBg)}>
                          <span className="flex items-center gap-2">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2B4376] to-[#4a6db3] text-[11px] font-bold text-white shadow-sm">
                              {nameInitial}
                            </span>
                            <span>{studentFullNameGu(st)}</span>
                          </span>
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
                          <td key={sub.subjectCode} className={cn("p-1 text-center align-top", sub.isAbsent ? "bg-amber-50" : colIdx === activeCol && "bg-blue-50/80")}>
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
                                onChange={(e) => updateCell(idx, sub.subjectCode, "termValue", e.target.value)}
                                onBlur={(e) => updateCell(idx, sub.subjectCode, "termValue", e.target.value)}
                                onFocus={(e) => {
                                  setActiveCol(colIdx);
                                  e.currentTarget.select();
                                }}
                                onKeyDown={(e) => handleMarksKeyDown(e, i, colIdx, "paper", idx)}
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
                                  onChange={(e) => updateCell(idx, sub.subjectCode, "internalValue", e.target.value)}
                                  onBlur={(e) => updateCell(idx, sub.subjectCode, "internalValue", e.target.value)}
                                  onFocus={(e) => {
                                  setActiveCol(colIdx);
                                  e.currentTarget.select();
                                }}
                                  onKeyDown={(e) => handleMarksKeyDown(e, i, colIdx, "internal", idx)}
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
                                  onChange={(e) => setAbsent(idx, sub.subjectCode, e.target.checked)}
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
                          <span
                            className={`mt-0.5 inline-flex items-center rounded-full px-2 py-px text-[10px] font-bold ${
                              stuPct >= 75
                                ? "bg-emerald-100 text-emerald-700"
                                : stuPct >= 50
                                  ? "bg-blue-100 text-blue-700"
                                  : stuPct >= 33
                                    ? "bg-amber-100 text-amber-700"
                                    : stuMax > 0 && info.complete
                                      ? "bg-red-100 text-red-700"
                                      : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {stuPct}%
                          </span>
                          <div className="mt-1">
                            {info.status === "pass" && (
                              <span className="inline-flex rounded-full bg-emerald-500 px-2 py-px text-[10px] font-bold text-white">
                                પાસ
                              </span>
                            )}
                            {info.status === "fail" && (
                              <span className="inline-flex rounded-full bg-red-500 px-2 py-px text-[10px] font-bold text-white">
                                નાપાસ
                              </span>
                            )}
                            {info.status === "pending" && (
                              <span className="inline-flex rounded-full bg-slate-200 px-2 py-px text-[10px] font-bold text-slate-500">
                                બાકી
                              </span>
                            )}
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

          {/* ── Sticky bottom action bar ── */}
          <div className="sticky bottom-3 z-30 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-xl backdrop-blur">
            <div className="min-w-[160px] flex-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>
                  પૂર્ણ {gridStats.complete}/{gridStats.total} · બાકી{" "}
                  {gridStats.pending}
                </span>
                <span>
                  {gridStats.total > 0
                    ? Math.round((gridStats.complete / gridStats.total) * 100)
                    : 0}
                  %
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                  style={{
                    width: `${
                      gridStats.total > 0
                        ? (gridStats.complete / gridStats.total) * 100
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
            {outOfMaxCount > 0 && (
              <span className="rounded-full bg-red-100 px-3 py-1.5 text-xs font-bold text-red-700">
                ⚠️ {outOfMaxCount} ગુણ મર્યાદા બહાર — સેવ પહેલા સુધારો
              </span>
            )}
            {(studentQuery.trim() || rowFilter !== "all") && (
              <span className="rounded-full bg-blue-100 px-3 py-1.5 text-xs font-bold text-blue-800">
                {displayRows.length}/{rows.length} દેખાય છે
              </span>
            )}
            {!data.editable && (
              <span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-800">
                ફક્ત જોવા માટે (પ્રકાશિત/લોક)
              </span>
            )}
            {data.editable && (
              <Button
                onClick={save}
                disabled={saving || outOfMaxCount > 0}
                className="gap-2 bg-emerald-600 font-bold shadow hover:bg-emerald-700"
              >
                {saving ? <Spinner size="sm" /> : <Save className="h-4 w-4" />}
                {saving ? t("results.save") + "..." : t("results.save")}
              </Button>
            )}
          </div>
        </>
      ) : data ? (
        <Card><CardContent className="p-12 text-center text-slate-500">{t("results.noStudentsInClass")}</CardContent></Card>
      ) : null}
    </div>
  );
}
