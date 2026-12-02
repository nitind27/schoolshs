"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CalendarCheck2,
  CheckCircle2,
  ClipboardCheck,
  Printer,
  Save,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { PageLoader, Spinner } from "@/components/ui/loader";
import { toast } from "@/components/ui/toast";
import { DEFAULT_ACADEMIC_YEAR, FINANCIAL_YEARS } from "@/lib/constants";
import { toLatinDigits } from "@/lib/digits";
import { cn } from "@/lib/utils";

type ClassOption = {
  id: string;
  name: string;
  standard: string;
  section: string;
  academicYear: string;
  studentCount?: number;
};

type TermSummary = {
  key: string;
  labelEn: string;
  labelGu: string;
  role: "component" | "final";
  totalDays: number;
  filledCount: number;
  studentCount: number;
  updatedAt?: string | null;
};

type AttendanceBucket = {
  present: number | null;
  total: number | null;
};

type StudentAttendanceRow = {
  studentId: string;
  firstName: string;
  middleName?: string | null;
  surname: string;
  firstNameGu?: string | null;
  middleNameGu?: string | null;
  surnameGu?: string | null;
  nameGu: string;
  rollNumber?: string | null;
  grNumber?: string | null;
  examSeatNumber?: string | null;
  presentDays: number | null;
  sem1: AttendanceBucket;
  sem2: AttendanceBucket;
  annual: AttendanceBucket;
};

type LoadedPayload = {
  class: {
    id: string;
    name: string;
    standard: string;
    section: string;
    academicYear: string;
    studentCount: number;
  };
  exam: {
    id: string;
    name: string;
    isPublished: boolean;
  };
  term: {
    key: string;
    labelEn: string;
    labelGu: string;
    role: "component" | "final";
  } | null;
  totalDays: number;
  terms: TermSummary[];
  students: StudentAttendanceRow[];
};

function pctBadgeClass(pct: number | null): string {
  if (pct == null) return "bg-slate-100 text-slate-500 border-slate-200";
  if (pct >= 75) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (pct >= 50) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-rose-50 text-rose-700 border-rose-200";
}

function ExamAttendanceInner() {
  const searchParams = useSearchParams();
  const initialClassId = searchParams.get("classId") || "";
  const initialTerm = searchParams.get("term") || "";

  const [academicYear, setAcademicYear] = useState(DEFAULT_ACADEMIC_YEAR);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(true);

  const [classId, setClassId] = useState(initialClassId);
  const [termKey, setTermKey] = useState(initialTerm);

  const [payload, setPayload] = useState<LoadedPayload | null>(null);
  const [totalDays, setTotalDays] = useState<string>("");
  const [rows, setRows] = useState<StudentAttendanceRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoadingClasses(true);
      fetch(
        `/api/results/class-overview?academicYear=${encodeURIComponent(academicYear)}`,
        { cache: "no-store" },
      )
        .then((r) => r.json())
        .then((d) => {
          if (!active) return;
          setClasses(d.classes || []);
        })
        .catch(() => {
          if (active) setClasses([]);
        })
        .finally(() => {
          if (active) setLoadingClasses(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [academicYear]);

  const loadAttendance = useCallback(
    async (targetClassId: string, targetTerm?: string) => {
      if (!targetClassId) return;
      setLoading(true);
      setError("");
      setSavedBanner(false);
      try {
        const q = new URLSearchParams({ classId: targetClassId });
        if (targetTerm) q.set("term", targetTerm);
        const res = await fetch(`/api/results/exam-attendance?${q}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "હાજરી લોડ કરવામાં ભૂલ થઈ");
        }
        setPayload(data as LoadedPayload);
        setTotalDays(data.totalDays > 0 ? String(data.totalDays) : "");
        setRows(data.students || []);
        if (data.term?.key && data.term.key !== targetTerm) {
          setTermKey(data.term.key);
        }
        setDirty(false);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Failed to load");
        setPayload(null);
        setRows([]);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!classId) {
        setPayload(null);
        setRows([]);
        return;
      }
      void loadAttendance(classId, termKey);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [classId, termKey, loadAttendance]);

  const totalDaysNum = useMemo(() => {
    if (totalDays.trim() === "") return 0;
    const n = Number(totalDays);
    return Number.isFinite(n) && n >= 0 ? Math.min(366, Math.round(n)) : 0;
  }, [totalDays]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((st) => {
      const hay = [
        st.nameGu,
        st.firstName,
        st.surname,
        st.grNumber,
        st.rollNumber,
        st.examSeatNumber,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, search]);

  const stats = useMemo(() => {
    const total = rows.length;
    let filled = 0;
    let sumPresent = 0;
    let invalidCount = 0;
    for (const r of rows) {
      if (r.presentDays != null) {
        filled += 1;
        sumPresent += r.presentDays;
        if (
          r.presentDays < 0 ||
          (totalDaysNum > 0 && r.presentDays > totalDaysNum) ||
          (totalDaysNum === 0 && r.presentDays > 0)
        ) {
          invalidCount += 1;
        }
      }
    }
    const avgPct =
      filled > 0 && totalDaysNum > 0
        ? Math.round((sumPresent / (filled * totalDaysNum)) * 1000) / 10
        : null;
    return { total, filled, invalidCount, avgPct };
  }, [rows, totalDaysNum]);

  const updatePresent = (studentId: string, raw: string) => {
    setDirty(true);
    setSavedBanner(false);
    setRows((prev) =>
      prev.map((row) => {
        if (row.studentId !== studentId) return row;
        if (raw.trim() === "") {
          return { ...row, presentDays: null };
        }
        const n = Math.round(Number(raw));
        return {
          ...row,
          presentDays: Number.isFinite(n) ? n : null,
        };
      }),
    );
  };

  const fillEmptyWithTotal = () => {
    if (totalDaysNum <= 0) {
      toast.error("પહેલા કુલ દિવસ (હાજરી કુલ) દાખલ કરો");
      return;
    }
    setDirty(true);
    setSavedBanner(false);
    setRows((prev) =>
      prev.map((r) =>
        r.presentDays == null ? { ...r, presentDays: totalDaysNum } : r,
      ),
    );
  };

  const clearAllPresent = () => {
    setDirty(true);
    setSavedBanner(false);
    setRows((prev) => prev.map((r) => ({ ...r, presentDays: null })));
  };

  const focusRowInput = (index: number) => {
    if (index < 0 || index >= filteredRows.length) return;
    const el = document.querySelector<HTMLInputElement>(
      `input[data-att-row="${index}"]`,
    );
    if (el) {
      el.focus();
      el.select();
    }
  };

  const handleRowKeyDown = (
    e: KeyboardEvent<HTMLInputElement>,
    idx: number,
  ) => {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      focusRowInput(e.shiftKey ? idx - 1 : idx + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusRowInput(idx - 1);
    }
  };

  const handleSave = async () => {
    if (!classId || !payload?.term?.key) return;
    if (stats.invalidCount > 0) {
      toast.error(
        `કુલ ${stats.invalidCount} વિદ્યાર્થીના હાજર દિવસ કુલ દિવસ (${totalDaysNum}) થી વધુ છે. લાલ બોક્સ સુધારો.`,
      );
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/results/exam-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId,
          term: payload.term.key,
          totalDays: totalDaysNum,
          students: rows.map((r) => ({
            studentId: r.studentId,
            presentDays: r.presentDays,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "સેવ કરવામાં ભૂલ થઈ");
      }
      toast.success("પરીક્ષા મુજબ હાજરી સફળતાપૂર્વક સેવ થઈ");
      setSavedBanner(true);
      setDirty(false);
      await loadAttendance(classId, payload.term.key);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed to save";
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const activeTermSummary = payload?.terms.find(
    (tm) => tm.key === payload.term?.key,
  );

  return (
    <PageShell
      title="પરીક્ષા / સત્ર મુજબ હાજરી નોંધ"
      subtitle="પ્રથમ સત્ર, દ્વિતીય સત્ર અને વાર્ષિક પરિણામ પત્રક માટે કુલ અને હાજર દિવસ દાખલ કરો"
      breadcrumbs={[
        { label: "ડેશબોર્ડ", href: "/dashboard" },
        { label: "પરિણામ હબ", href: "/results" },
        { label: "પરીક્ષા મુજબ હાજરી" },
      ]}
      icon={<CalendarCheck2 className="h-5 w-5" />}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/results">
            <Button type="button" variant="outline" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              પરિણામ હબ
            </Button>
          </Link>
          {classId && (
            <>
              <Link
                href={`/results/term?classId=${encodeURIComponent(classId)}${payload?.term?.key ? `&term=${encodeURIComponent(payload.term.key)}` : ""}`}
              >
                <Button type="button" variant="outline" size="sm">
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  ગુણ એન્ટ્રી
                </Button>
              </Link>
              <Link
                href={`/results/print?classId=${encodeURIComponent(classId)}${payload?.exam?.id ? `&examId=${encodeURIComponent(payload.exam.id)}` : ""}&mode=all`}
              >
                <Button
                  type="button"
                  size="sm"
                  className="bg-[#0f294a] text-white hover:bg-[#163a66]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  પરિણામ પ્રિન્ટ જુઓ
                </Button>
              </Link>
            </>
          )}
        </div>
      }
    >
      {/* 1. Filter & Term Switcher */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Select
            label="શૈક્ષણિક વર્ષ"
            value={academicYear}
            onChange={(e) => {
              setAcademicYear(e.target.value);
              setClassId("");
              setTermKey("");
              setPayload(null);
              setRows([]);
            }}
            options={FINANCIAL_YEARS.map((y) => ({ value: y, label: y }))}
            hideEmptyOption
          />
          <Select
            label="ધોરણ અને વર્ગ પસંદ કરો"
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setTermKey("");
            }}
            options={classes.map((c) => ({
              value: c.id,
              label: `${c.name} (${c.standard}-${c.section})`,
            }))}
            disabled={loadingClasses}
          />
          {payload?.terms && payload.terms.length > 0 && (
            <div className="flex flex-col justify-end">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between gap-2">
                <div className="text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">પરીક્ષા: </span>
                  {payload.exam.name}
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-cyan-100 px-2 py-0.5 text-[11px] font-bold text-cyan-800">
                  <Users className="h-3 w-3" />
                  {payload.class.studentCount}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Exam Term / Semester Tabs */}
        {payload?.terms && payload.terms.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                પરીક્ષા / સત્ર પસંદ કરો (Sem Wise Attendance)
              </span>
              {activeTermSummary && (
                <span className="text-xs font-semibold text-slate-600">
                  પૂર્ણ: {activeTermSummary.filledCount}/{activeTermSummary.studentCount} વિદ્યાર્થી
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {payload.terms.map((tm) => {
                const isActive = tm.key === payload.term?.key;
                const complete =
                  tm.totalDays > 0 &&
                  tm.studentCount > 0 &&
                  tm.filledCount >= tm.studentCount;
                return (
                  <button
                    key={tm.key}
                    type="button"
                    onClick={() => {
                      if (
                        dirty &&
                        !window.confirm(
                          "તમે કરેલા ફેરફારો સેવ કર્યા નથી. શું બીજા સત્ર પર જવું છે?",
                        )
                      ) {
                        return;
                      }
                      setTermKey(tm.key);
                    }}
                    className={cn(
                      "group relative flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-left transition-all",
                      isActive
                        ? "border-[#0f294a] bg-[#0f294a] text-white shadow-sm"
                        : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-cyan-300 hover:bg-cyan-50/40",
                    )}
                  >
                    <div>
                      <div className="text-sm font-bold leading-tight">
                        {tm.labelGu || tm.labelEn}
                      </div>
                      <div
                        className={cn(
                          "text-[11px] mt-0.5 tabular-nums",
                          isActive ? "text-cyan-200" : "text-slate-500",
                        )}
                      >
                        {tm.totalDays > 0
                          ? `કુલ ${tm.totalDays} દિવસ · ${tm.filledCount}/${tm.studentCount}`
                          : "હજી દાખલ નથી"}
                      </div>
                    </div>
                    {complete && (
                      <CheckCircle2
                        className={cn(
                          "h-4 w-4 shrink-0",
                          isActive ? "text-emerald-300" : "text-emerald-600",
                        )}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {savedBanner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              હાજરી સફળતાપૂર્વક સેવ થઈ ગઈ છે — પરિણામ પ્રગતિપત્રકમાં{" "}
              <strong>હાજરી કુલ</strong> અને <strong>હાજર દિવસ</strong> આપમેળે અપડેટ થઈ જશે.
            </span>
          </div>
          <Link
            href={`/results/print?classId=${encodeURIComponent(classId)}&mode=all`}
            className="text-xs underline font-bold text-emerald-900 shrink-0"
          >
            પરિણામ જુઓ →
          </Link>
        </div>
      )}

      {loading ? (
        <PageLoader />
      ) : !classId ? (
        <Card className="border-dashed">
          <CardContent className="p-12 text-center">
            <CalendarCheck2 className="h-12 w-12 mx-auto text-slate-300 mb-3" />
            <p className="text-base font-bold text-slate-700">
              ઉપરથી ધોરણ અને વર્ગ પસંદ કરો
            </p>
            <p className="text-xs text-slate-500 mt-1">
              વર્ગ પસંદ કરતા જ પ્રથમ / દ્વિતીય સત્ર મુજબ દરેક વિદ્યાર્થીની હાજરી નોંધ ખુલી જશે.
            </p>
          </CardContent>
        </Card>
      ) : payload && rows.length > 0 ? (
        <>
          {/* 2. Total Days (હાજરી કુલ) + Quick Helpers + Live KPI Bar */}
          <div className="rounded-2xl border border-[#0f294a]/15 bg-gradient-to-br from-[#091d3a] via-[#0f294a] to-[#0e4a5c] p-4 sm:p-5 text-white shadow-md">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <label
                    htmlFor="exam-total-days"
                    className="block text-xs font-bold text-cyan-200 uppercase tracking-wider mb-1"
                  >
                    હાજરી કુલ (કુલ કામકાજના દિવસ)
                  </label>
                  <div className="flex items-center gap-2.5">
                    <input
                      id="exam-total-days"
                      type="number"
                      min={0}
                      max={366}
                      step={1}
                      value={totalDays}
                      placeholder="દા.ત. 105"
                      onChange={(e) => {
                        setTotalDays(e.target.value);
                        setDirty(true);
                        setSavedBanner(false);
                      }}
                      className="w-32 h-11 rounded-xl border-2 border-cyan-300/60 bg-white px-3 text-center text-lg font-extrabold text-[#0f294a] shadow-inner focus:border-amber-400 focus:outline-none tabular-nums"
                    />
                    <span className="text-xs text-slate-200 max-w-[200px] leading-snug">
                      માંથી દરેક વિદ્યાર્થીના{" "}
                      <strong className="text-amber-300">હાજર દિવસ</strong>{" "}
                      નીચે લખો
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:border-l sm:border-white/15 sm:pl-4">
                  <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2">
                    <div className="text-[10px] text-cyan-200">દાખલ</div>
                    <div className="text-base font-black tabular-nums">
                      {stats.filled}/{stats.total}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2">
                    <div className="text-[10px] text-cyan-200">સરેરાશ %</div>
                    <div className="text-base font-black tabular-nums">
                      {stats.avgPct != null ? `${stats.avgPct}%` : "—"}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={fillEmptyWithTotal}
                  className="bg-white/10 border-white/25 text-white hover:bg-white/20"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  ખાલીમાં કુલ દિવસ ભરો
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={clearAllPresent}
                  className="bg-white/10 border-white/25 text-white hover:bg-white/20"
                >
                  બધું સાફ કરો
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSave}
                  disabled={saving}
                  className="bg-emerald-500 text-white hover:bg-emerald-600 shadow-sm font-bold"
                >
                  {saving ? <Spinner size="sm" /> : <Save className="h-3.5 w-3.5" />}
                  સેવ કરો
                </Button>
              </div>
            </div>
          </div>

          {/* Search & Hint Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="નામ, GR નં, રોલ નં અથવા પરીક્ષા નં થી શોધો..."
                className="w-full h-9 rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-sm focus:border-cyan-500 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="text-xs text-slate-500 flex items-center gap-3">
              <span>Enter ↓ · Shift+Enter ↑ થી ઝડપથી આગળ વધો</span>
              {stats.invalidCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                  <AlertCircle className="h-3.5 w-3.5" />
                  {stats.invalidCount} ભૂલ (કુલ દિવસથી વધુ)
                </span>
              )}
            </div>
          </div>

          {/* 3. Desktop Smooth Table */}
          <Card className="hidden md:block overflow-hidden border-slate-200 shadow-sm">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs uppercase">
                      <th className="py-2.5 px-3 text-left w-12">#</th>
                      <th className="py-2.5 px-3 text-center w-20">રોલ નં</th>
                      <th className="py-2.5 px-3 text-center w-24">પરીક્ષા નં</th>
                      <th className="py-2.5 px-3 text-center w-28">G.R. નં</th>
                      <th className="py-2.5 px-3 text-left">વિદ્યાર્થીનું નામ</th>
                      <th className="py-2.5 px-3 text-center w-44">
                        <div>હાજર દિવસ</div>
                        <div className="text-[10px] font-normal text-cyan-700 lowercase">
                          (કુલ {totalDaysNum || 0} માંથી)
                        </div>
                      </th>
                      <th className="py-2.5 px-3 text-center w-24">ટકાવારી %</th>
                      <th className="py-2.5 px-3 text-left min-w-[210px]">
                        પરિણામ પત્રક પ્રિવ્યૂ (સત્ર ૧ / સત્ર ૨ / વાર્ષિક)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map((st, idx) => {
                      const isInvalid =
                        st.presentDays != null &&
                        (st.presentDays < 0 ||
                          (totalDaysNum > 0 && st.presentDays > totalDaysNum) ||
                          (totalDaysNum === 0 && st.presentDays > 0));
                      const rowPct =
                        st.presentDays != null && totalDaysNum > 0 && !isInvalid
                          ? Math.round((st.presentDays / totalDaysNum) * 1000) /
                            10
                          : null;
                      return (
                        <tr
                          key={st.studentId}
                          className={cn(
                            "border-b border-slate-100 transition-colors hover:bg-cyan-50/30",
                            isInvalid && "bg-rose-50/60",
                          )}
                        >
                          <td className="py-2 px-3 text-slate-400 font-mono text-xs">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3 text-center font-mono text-xs font-semibold text-slate-700">
                            {st.rollNumber || "—"}
                          </td>
                          <td className="py-2 px-3 text-center">
                            {st.examSeatNumber ? (
                              <span className="inline-flex items-center rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-xs font-bold text-indigo-700 tabular-nums">
                                {toLatinDigits(st.examSeatNumber)}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-xs">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-center font-mono text-xs text-slate-700">
                            {st.grNumber || "—"}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900 font-gujarati">
                            {st.nameGu}
                          </td>
                          <td className="py-1.5 px-3 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                max={totalDaysNum || 366}
                                step={1}
                                data-att-row={idx}
                                value={st.presentDays ?? ""}
                                placeholder="0"
                                onChange={(e) =>
                                  updatePresent(st.studentId, e.target.value)
                                }
                                onFocus={(e) => e.currentTarget.select()}
                                onKeyDown={(e) => handleRowKeyDown(e, idx)}
                                className={cn(
                                  "w-20 h-9 rounded-lg text-center text-sm font-bold tabular-nums focus:outline-none",
                                  isInvalid
                                    ? "border-2 border-rose-500 bg-rose-50 text-rose-700"
                                    : "border border-slate-300 bg-white text-slate-900 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-200",
                                )}
                              />
                              <span className="text-xs text-slate-400 tabular-nums">
                                / {totalDaysNum || 0}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-3 text-center">
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-bold tabular-nums",
                                pctBadgeClass(rowPct),
                              )}
                            >
                              {rowPct != null ? `${rowPct}%` : "—"}
                            </span>
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                                સત્ર ૧:{" "}
                                <strong className="text-slate-900">
                                  {st.sem1.present ?? "—"}/{st.sem1.total ?? "—"}
                                </strong>
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                                સત્ર ૨:{" "}
                                <strong className="text-slate-900">
                                  {st.sem2.present ?? "—"}/{st.sem2.total ?? "—"}
                                </strong>
                              </span>
                              <span className="rounded bg-cyan-50 border border-cyan-200 px-1.5 py-0.5 text-cyan-800">
                                વાર્ષિક:{" "}
                                <strong>
                                  {st.annual.present ?? "—"}
                                  /{st.annual.total ?? "—"}
                                </strong>
                              </span>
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

          {/* 4. Mobile Responsive Cards */}
          <div className="grid gap-3 md:hidden">
            {filteredRows.map((st, idx) => {
              const isInvalid =
                st.presentDays != null &&
                (st.presentDays < 0 ||
                  (totalDaysNum > 0 && st.presentDays > totalDaysNum) ||
                  (totalDaysNum === 0 && st.presentDays > 0));
              const rowPct =
                st.presentDays != null && totalDaysNum > 0 && !isInvalid
                  ? Math.round((st.presentDays / totalDaysNum) * 1000) / 10
                  : null;
              return (
                <div
                  key={st.studentId}
                  className={cn(
                    "rounded-2xl border bg-white p-3.5 shadow-xs space-y-2.5",
                    isInvalid ? "border-rose-300 bg-rose-50/40" : "border-slate-200",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 font-gujarati truncate">
                        {idx + 1}. {st.nameGu}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                        <span>રોલ: {st.rollNumber || "—"}</span>
                        {st.examSeatNumber && (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-bold text-indigo-700">
                            પરીક્ષા નં: {toLatinDigits(st.examSeatNumber)}
                          </span>
                        )}
                        <span>GR: {st.grNumber || "—"}</span>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-xs font-bold tabular-nums shrink-0",
                        pctBadgeClass(rowPct),
                      )}
                    >
                      {rowPct != null ? `${rowPct}%` : "—"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100">
                    <label className="text-xs font-semibold text-slate-600">
                      હાજર દિવસ (કુલ {totalDaysNum || 0} માંથી):
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalDaysNum || 366}
                      step={1}
                      value={st.presentDays ?? ""}
                      placeholder="0"
                      onChange={(e) =>
                        updatePresent(st.studentId, e.target.value)
                      }
                      className={cn(
                        "w-24 h-9 rounded-lg text-center text-sm font-bold tabular-nums",
                        isInvalid
                          ? "border-2 border-rose-500 bg-rose-50 text-rose-700"
                          : "border border-slate-300 bg-white text-slate-900",
                      )}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* 5. Sticky Bottom Save Bar */}
          <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 backdrop-blur px-4 py-3 shadow-lg">
            <div className="text-xs text-slate-600 flex items-center gap-2">
              {dirty ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 font-bold text-amber-800">
                  વણસેવ કરેલા ફેરફાર બાકી છે
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                  <CheckCircle2 className="h-4 w-4" />
                  બધી માહિતી અદ્યતન છે
                </span>
              )}
              <span className="hidden sm:inline text-slate-400">·</span>
              <span className="hidden sm:inline">
                {payload.term?.labelGu || payload.term?.labelEn} (કુલ {totalDaysNum} દિવસ)
              </span>
            </div>
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="bg-[#0f294a] text-white hover:bg-[#163a66] font-bold"
            >
              {saving ? <Spinner size="sm" /> : <Save className="h-4 w-4" />}
              હાજરી સેવ કરો
            </Button>
          </div>
        </>
      ) : payload ? (
        <Card>
          <CardContent className="p-12 text-center text-slate-500">
            આ વર્ગમાં કોઈ સક્રિય વિદ્યાર્થી નથી.
          </CardContent>
        </Card>
      ) : null}
    </PageShell>
  );
}

export default function ExamAttendancePage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <ExamAttendanceInner />
    </Suspense>
  );
}
