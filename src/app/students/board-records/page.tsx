"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  ExternalLink,
  FileSpreadsheet,
  GraduationCap,
  LayoutGrid,
  PenLine,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  X,
} from "lucide-react";
import { BoardAnalysisPanel } from "@/components/board-records/board-analysis-panel";
import { BoardSeatEntry } from "@/components/board-records/board-seat-entry";
import { DivisionResultsView } from "@/components/board-records/division-results";
import { GradeLegend } from "@/components/board-records/grade-legend";
import { GsebBulkFetch, studentsToGsebBulk } from "@/components/board-records/gseb-bulk-fetch";
import { PageShell } from "@/components/layout/page-shell";
import { SeatNumbersGuide } from "@/components/students/seat-numbers-guide";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/loader";
import { TablePagination } from "@/components/ui/table-pagination";
import { toast } from "@/components/ui/toast";
import { useT } from "@/i18n/locale-provider";
import {
  analyzeBoardStudents,
  type BoardStudent,
  formatBoardNo,
  gsebGrade,
  resultStatus,
} from "@/lib/board-records/gseb";
import { PAGE_SIZE, paginateSlice } from "@/lib/pagination";
import { cn } from "@/lib/utils";

type ViewMode = "home" | "entry" | "analysis" | "divisions" | "table";
type StandardFilter = "10" | "12";

const VIEW_MODES: ViewMode[] = ["home", "entry", "analysis", "divisions", "table"];

function parseView(raw: string | null): ViewMode {
  if (raw && VIEW_MODES.includes(raw as ViewMode)) return raw as ViewMode;
  return "home";
}

function BoardRecordsContent() {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const basePath = pathname.startsWith("/teacher")
    ? "/teacher/board-records"
    : "/students/board-records";

  const view = parseView(searchParams.get("view"));
  const standard: StandardFilter = searchParams.get("std") === "12" ? "12" : "10";

  const navigateBoard = useCallback(
    (next: { view?: ViewMode; std?: StandardFilter }, mode: "push" | "replace" = "push") => {
      const v = next.view ?? view;
      const s = next.std ?? standard;
      const params = new URLSearchParams();
      params.set("std", s);
      if (v !== "home") params.set("view", v);
      const href = `${pathname}?${params.toString()}`;
      if (mode === "replace") router.replace(href);
      else router.push(href);
    },
    [pathname, router, standard, view],
  );

  const goView = useCallback((v: ViewMode) => navigateBoard({ view: v }), [navigateBoard]);
  const goHome = useCallback(() => navigateBoard({ view: "home" }), [navigateBoard]);

  const [students, setStudents] = useState<BoardStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [tablePage, setTablePage] = useState(1);
  const [importCsv, setImportCsv] = useState("");
  const [importing, setImporting] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [overview, setOverview] = useState<{
    ssc: { totalStudents: number; totalClasses: number; seatsFilled: number };
    hsc: { totalStudents: number; totalClasses: number; seatsFilled: number };
  } | null>(null);
  const reqSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++reqSeq.current;
    setLoading(true);
    try {
      const [board, ov] = await Promise.all([
        fetch("/api/board-records", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/board-records/overview", { cache: "no-store" }).then((r) => r.json()),
      ]);
      if (seq !== reqSeq.current) return;
      setStudents(board.students || []);
      if (ov?.ssc) setOverview(ov);
    } catch {
      if (seq === reqSeq.current) setStudents([]);
    } finally {
      if (seq === reqSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const tmr = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(tmr);
  }, [load]);

  const runImport = async () => {
    if (!importCsv.trim()) return;
    setImporting(true);
    try {
      const res = await fetch("/api/board-records/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv: importCsv }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");
      toast.success(
        t("boardRecords.importDone", { created: data.created, updated: data.updated }),
      );
      setImportCsv("");
      void load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    } finally {
      setImporting(false);
    }
  };

  const analysis = useMemo(
    () => analyzeBoardStudents(students, standard),
    [students, standard],
  );

  const sections = useMemo(() => {
    const set = new Set(
      students
        .filter((s) => s.standard === standard)
        .map((s) => s.section?.toUpperCase())
        .filter(Boolean),
    );
    return ["", ...[...set].sort()];
  }, [students, standard]);

  const filteredDivisions = useMemo(() => {
    if (!sectionFilter) return analysis.divisions;
    return analysis.divisions.filter((d) => d.section === sectionFilter);
  }, [analysis.divisions, sectionFilter]);

  const tableRows = useMemo(() => {
    let rows = analysis.divisions.flatMap((d) => d.students);
    if (search.trim()) {
      const q = search.toLowerCase();
      rows = rows.filter(
        (s) =>
          `${s.firstName} ${s.surname}`.toLowerCase().includes(q) ||
          (s.grNumber || "").toLowerCase().includes(q) ||
          (s.rollNumber || "").toLowerCase().includes(q) ||
          (s.boardSeatNo || "").toLowerCase().includes(q),
      );
    }
    return rows;
  }, [analysis.divisions, search]);

  const pagedTableRows = useMemo(
    () => paginateSlice(tableRows, tablePage, PAGE_SIZE),
    [tableRows, tablePage],
  );

  const gsebBulkStudents = useMemo(
    () => studentsToGsebBulk(analysis.divisions.flatMap((d) => d.students)),
    [analysis.divisions],
  );

  const stdOverview = overview?.[standard === "10" ? "ssc" : "hsc"];
  const digitNeed = standard === "12" ? 6 : 7;
  const seatsReady = gsebBulkStudents.filter(
    (s) => s.seatNo && s.seatNo !== "—" && s.seatNo.replace(/\D/g, "").length === digitNeed,
  ).length;

  const printLinks = [
    {
      href: `${basePath}/result-list`,
      title: t("boardRecords.hubFeatureResultList"),
      desc: t("boardRecords.hubFeatureResultListDesc"),
      icon: ClipboardList,
      tone: "border-indigo-200 bg-indigo-50/70 text-indigo-800",
    },
    {
      href: `${basePath}/exam-result-sheet`,
      title: t("boardRecords.hubFeatureExamSheet"),
      desc: t("boardRecords.hubFeatureExamSheetDesc"),
      icon: BookOpen,
      tone: "border-emerald-200 bg-emerald-50/70 text-emerald-800",
    },
    {
      href: `${basePath}/overall-analysis`,
      title: t("boardRecords.hubFeatureOverall"),
      desc: t("boardRecords.hubFeatureOverallDesc"),
      icon: BarChart3,
      tone: "border-amber-200 bg-amber-50/70 text-amber-800",
    },
  ];

  const viewLabel =
    view === "entry"
      ? t("boardRecords.viewEntry")
      : view === "divisions"
        ? t("boardRecords.viewDivisions")
        : view === "analysis"
          ? t("boardRecords.viewAnalysis")
          : view === "table"
            ? t("boardRecords.viewTable")
            : t("boardRecords.hubHome");

  const crumbs =
    view === "home"
      ? [
          { label: t("nav.dashboard"), href: "/dashboard" },
          { label: t("navExt.boardRecords") },
        ]
      : [
          { label: t("nav.dashboard"), href: "/dashboard" },
          { label: t("navExt.boardRecords"), href: `${pathname}?std=${standard}` },
          { label: viewLabel },
        ];

  const totalStudentsStd =
    stdOverview?.totalStudents ?? students.filter((s) => s.standard === standard).length;
  const seatsFilledStd = stdOverview?.seatsFilled ?? seatsReady;

  return (
    <PageShell
      title={t("boardRecords.title")}
      subtitle={
        standard === "10"
          ? t("boardRecords.sscSubtitle")
          : t("boardRecords.hscSubtitle")
      }
      icon={<GraduationCap className="h-5 w-5" />}
      breadcrumbs={crumbs}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {view !== "home" && (
            <Button type="button" size="sm" variant="outline" onClick={goHome}>
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("common.back")}
            </Button>
          )}
          <a
            href="https://result.gseb.org/"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Button type="button" size="sm" variant="outline">
              <ExternalLink className="h-3.5 w-3.5 text-teal-700" />
              GSEB પોર્ટલ
            </Button>
          </a>
          <Button type="button" size="sm" variant="outline" onClick={() => void load()}>
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            {t("boardRecords.refresh")}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 pb-10">
        {/* Royal Navy Hero with Clear Std 10 / Std 12 Switcher & 4 Live Stats */}
        <section
          className="relative overflow-hidden rounded-2xl border border-[#0f294a]/25 p-4 sm:p-5 text-white shadow-lg"
          style={{
            background:
              "radial-gradient(ellipse 65% 90% at 100% 0%, rgb(20 184 166 / 0.25), transparent 55%), radial-gradient(ellipse 55% 75% at 0% 100%, rgb(245 158 11 / 0.14), transparent 55%), linear-gradient(135deg, #08172b 0%, #0f294a 58%, #0d4a5a 100%)",
          }}
        >
          <div className="grid gap-4 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 space-y-3">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300">
                <Sparkles className="h-3 w-3" />
                બોર્ડ પરિણામ અને GSEB સિંક કેન્દ્ર
              </div>

              {/* Big Clean Std 10 / Std 12 Toggle */}
              <div className="inline-flex rounded-xl bg-white/10 p-1 border border-white/15">
                {(
                  [
                    ["10", t("boardRecords.sscResults"), overview?.ssc.totalStudents ?? students.filter((s) => s.standard === "10").length],
                    ["12", t("boardRecords.hscResults"), overview?.hsc.totalStudents ?? students.filter((s) => s.standard === "12").length],
                  ] as const
                ).map(([std, label, cnt]) => (
                  <button
                    key={std}
                    type="button"
                    onClick={() => {
                      setSectionFilter("");
                      navigateBoard({ std, view: view === "home" ? "home" : view });
                    }}
                    className={cn(
                      "flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-extrabold transition",
                      standard === std
                        ? "bg-white text-[#08172b] shadow-sm"
                        : "text-sky-100 hover:bg-white/10",
                    )}
                  >
                    <GraduationCap className="h-4 w-4" />
                    <span>{label}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.2 text-[10px] tabular-nums",
                        standard === std
                          ? "bg-[#0f294a] text-amber-300"
                          : "bg-white/15 text-white",
                      )}
                    >
                      {cnt}
                    </span>
                  </button>
                ))}
              </div>

              <p className="text-xs text-slate-300 leading-relaxed max-w-xl">
                સરળ ૩ પગલાં: (૧) વિદ્યાર્થીઓના બોર્ડ સીટ નંબર ઉમેરો → (૨) એક ક્લિકમાં સીધા <strong className="text-white">result.gseb.org</strong> પરથી અસલી પરિણામ લાવો → (૩) પત્રક અને વિશ્લેષણ પ્રિન્ટ કરો.
              </p>
            </div>

            <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  કુલ વિદ્યાર્થીઓ
                </span>
                <strong className="mt-0.5 block text-lg font-black text-white">
                  {totalStudentsStd}
                </strong>
                <span className="block text-[10px] text-sky-200">
                  {stdOverview?.totalClasses ?? sections.filter(Boolean).length} વર્ગો
                </span>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  સીટ નંબર ભરાયેલ
                </span>
                <strong className="mt-0.5 block text-lg font-black text-amber-300">
                  {seatsFilledStd} / {totalStudentsStd}
                </strong>
                <span className="block text-[10px] text-amber-200">
                  {digitNeed}-અંક ({standard === "10" ? "SSC" : "HSC"})
                </span>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  GSEB માટે તૈયાર
                </span>
                <strong className="mt-0.5 block text-lg font-black text-emerald-300">
                  {seatsReady}
                </strong>
                <span className="block text-[10px] text-emerald-200">માન્ય સીટ</span>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  પાસ / સરેરાશ
                </span>
                <strong className="mt-0.5 block text-lg font-black text-white">
                  {analysis.passCount}
                  <span className="text-xs font-bold text-sky-200 ml-1">
                    {analysis.average != null ? `(${analysis.average}%)` : ""}
                  </span>
                </strong>
                <span className="block text-[10px] text-rose-200">
                  {analysis.failCount} નાપાસ · {analysis.pending} બાકી
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Clean Numbered View Switcher */}
        <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs">
          {(
            [
              ["home", "મુખ્ય ડેશબોર્ડ", LayoutGrid],
              ["entry", "૧. સીટ નંબર એન્ટ્રી", PenLine],
              ["divisions", "૨. વર્ગવાર & GSEB ફેચ", Download],
              ["analysis", "૩. પરિણામ વિશ્લેષણ", BarChart3],
              ["table", "૪. પૂરી યાદી (Table)", Table2],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              type="button"
              onClick={() => goView(v)}
              className={cn(
                "flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold whitespace-nowrap transition",
                view === v
                  ? "bg-[#0f294a] text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* HOME VIEW — Simple 3-Step Flow + Bulk GSEB Fetch + Print Cards */}
        {view === "home" && (
          <div className="space-y-4">
            {/* Simple 1-2-3 Interactive Workflow Steps */}
            <div className="grid gap-3 md:grid-cols-3">
              <button
                type="button"
                onClick={() => goView("entry")}
                className="group text-left rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-white p-4 shadow-2xs hover:border-emerald-400 hover:shadow-md transition"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-700 text-xs font-black text-white">
                    ૧
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                    {seatsFilledStd}/{totalStudentsStd} ભરાયેલ
                  </span>
                </div>
                <p className="text-sm font-black text-slate-900 group-hover:text-emerald-800">
                  સીટ નંબર દાખલ કરો
                </p>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  દરેક વિદ્યાર્થીનો {digitNeed}-અંકનો બોર્ડ સીટ નંબર (દા.ત. {standard === "10" ? "A1234567" : "B123456"}) દાખલ કરો અથવા Excel થી અપલોડ કરો.
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700">
                  સીટ એન્ટ્રી ખોલો <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => goView("divisions")}
                className="group text-left rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50/70 via-white to-white p-4 shadow-2xs hover:border-violet-400 hover:shadow-md transition"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-violet-700 text-xs font-black text-white">
                    ૨
                  </span>
                  <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-extrabold text-violet-800">
                    {seatsReady} તૈયાર
                  </span>
                </div>
                <p className="text-sm font-black text-slate-900 group-hover:text-violet-800">
                  GSEB થી પરિણામ લાવો
                </p>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  સીધા <strong>result.gseb.org</strong> પરથી બધા વિદ્યાર્થીઓનું અસલી નામ, ટકા, ગ્રેડ અને વિષયવાર માર્ક્સ એક સાથે સેવ કરો.
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-extrabold text-violet-700">
                  વર્ગવાર જુઓ / ફેચ કરો <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => goView("analysis")}
                className="group text-left rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50/70 via-white to-white p-4 shadow-2xs hover:border-sky-400 hover:shadow-md transition"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0f294a] text-xs font-black text-white">
                    ૩
                  </span>
                  <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-extrabold text-sky-900">
                    {analysis.passCount} પાસ
                  </span>
                </div>
                <p className="text-sm font-black text-slate-900 group-hover:text-[#0f294a]">
                  વિશ્લેષણ અને પ્રિન્ટ
                </p>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  ગ્રેડ વિતરણ (A1–E), ટોપર્સ, પાસ-નાપાસ ટકાવારી અને શાળાનું સત્તાવાર બોર્ડ પત્રક પ્રિન્ટ કરો.
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-extrabold text-[#0f294a]">
                  વિશ્લેષણ જુઓ <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            </div>

            {/* Direct Bulk GSEB Fetch Box Right on Home */}
            <GsebBulkFetch
              students={gsebBulkStudents}
              standard={standard}
              onComplete={() => void load()}
              onGoEntry={() => goView("entry")}
            />

            {/* Print & Official Registers */}
            <Card className="rounded-2xl border-slate-200/90 p-4 sm:p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-900">
                  <Printer className="h-4 w-4 text-[#0f294a]" />
                  પ્રિન્ટ અને સત્તાવાર રજિસ્ટર
                </h3>
                <button
                  type="button"
                  onClick={() => goView("table")}
                  className="text-xs font-extrabold text-teal-700 hover:underline"
                >
                  બધા વિદ્યાર્થીઓની યાદી જુઓ →
                </button>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                {printLinks.map((p) => (
                  <Link
                    key={p.href}
                    href={p.href}
                    className="group rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 hover:bg-white hover:border-teal-300 hover:shadow-sm transition"
                  >
                    <div className="flex items-center gap-2.5 mb-1.5">
                      <span
                        className={cn(
                          "inline-flex h-8 w-8 items-center justify-center rounded-lg border",
                          p.tone,
                        )}
                      >
                        <p.icon className="h-4 w-4" />
                      </span>
                      <p className="text-sm font-black text-slate-900 group-hover:text-teal-800">
                        {p.title}
                      </p>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{p.desc}</p>
                  </Link>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* VIEW 1: SEAT NUMBER ENTRY */}
        {view === "entry" && (
          <div className="space-y-3">
            <SeatNumbersGuide
              teacher={pathname.startsWith("/teacher")}
              highlight="board"
            />
            <BoardSeatEntry standard={standard} onSaved={() => void load()} />
          </div>
        )}

        {/* VIEW 2, 3, 4: DIVISIONS / ANALYSIS / TABLE */}
        {view !== "home" && view !== "entry" && (
          <>
            <GsebBulkFetch
              students={gsebBulkStudents}
              standard={standard}
              onComplete={() => void load()}
              onGoEntry={() => goView("entry")}
            />

            {/* Filter Toolbar */}
            <Card className="rounded-2xl border-slate-200/90 p-3 sm:p-4 shadow-sm">
              <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
                <div className="relative flex-1 md:max-w-md">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setTablePage(1);
                    }}
                    placeholder={t("boardRecords.searchPlaceholder")}
                    className="w-full h-9 pl-9 pr-8 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch("");
                        setTablePage(1);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {sections.map((sec) => (
                    <button
                      key={sec || "all"}
                      type="button"
                      onClick={() => {
                        setSectionFilter(sec);
                        setTablePage(1);
                      }}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-bold transition",
                        sectionFilter === sec
                          ? "border-transparent bg-[#0f294a] text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-300",
                      )}
                    >
                      {sec ? `વર્ગ ${sec}` : t("boardRecords.filterAll")}
                    </button>
                  ))}
                </div>
              </div>
            </Card>

            {loading ? (
              <Card className="flex h-56 flex-col items-center justify-center gap-3 rounded-2xl">
                <Spinner size="lg" />
                <p className="text-xs font-semibold text-slate-500">
                  {t("boardRecords.loadingRecords")}
                </p>
              </Card>
            ) : analysis.total === 0 ? (
              <Card className="rounded-2xl border-dashed border-2 border-slate-200 p-14 text-center space-y-3">
                <GraduationCap className="mx-auto h-12 w-12 text-slate-300" />
                <p className="text-sm font-semibold text-slate-500">
                  {t("boardRecords.noStdStudents", { std: standard })}
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => goView("entry")}
                  className="bg-emerald-700 hover:bg-emerald-800"
                >
                  <PenLine className="h-4 w-4" />
                  {t("boardRecords.hubPrimaryEntry")}
                </Button>
              </Card>
            ) : (
              <>
                {view === "analysis" && <BoardAnalysisPanel analysis={analysis} />}
                {view === "divisions" && (
                  <DivisionResultsView
                    divisions={filteredDivisions}
                    standard={standard}
                    onFetchGseb={() => void load()}
                  />
                )}
                {view === "table" && (
                  <Card className="overflow-hidden rounded-2xl border-slate-200/90 shadow-sm">
                    <div className="border-b border-slate-100 bg-slate-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-black text-slate-900">
                        {analysis.title} — {t("boardRecords.allResults")} ({tableRows.length})
                      </p>
                      <GradeLegend compact />
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[760px] text-sm">
                        <thead>
                          <tr className="border-b bg-[#0f294a] text-white text-left text-[11px] font-bold uppercase">
                            <th className="px-4 py-3">{t("boardRecords.colRank")}</th>
                            <th className="px-4 py-3">{t("boardRecords.colStudent")}</th>
                            <th className="px-4 py-3">{t("boardRecords.colClass")}</th>
                            <th className="px-4 py-3">{t("boardRecords.colBoardNo")}</th>
                            <th className="px-4 py-3">{t("boardRecords.colPct10")}</th>
                            <th className="px-4 py-3">{t("boardRecords.colGrade")}</th>
                            <th className="px-4 py-3">{t("boardRecords.colResult")}</th>
                            <th className="px-4 py-3">{t("boardRecords.colMarksheet")}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {pagedTableRows.map((s) => {
                            const g = gsebGrade(s.displayPct);
                            const ms =
                              standard === "10" ? s.marksheet10Path : s.marksheet12Path;
                            return (
                              <tr key={s.id} className="hover:bg-slate-50/80 transition">
                                <td className="px-4 py-2.5 font-bold text-slate-500 tabular-nums">
                                  #{s.rank}
                                </td>
                                <td className="px-4 py-2.5 font-bold text-slate-900">
                                  {s.firstName} {s.surname}
                                </td>
                                <td className="px-4 py-2.5">
                                  <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-xs font-bold text-indigo-800">
                                    {s.section || "—"}
                                  </span>
                                </td>
                                <td className="px-4 py-2.5 font-mono text-xs font-bold text-sky-800">
                                  {formatBoardNo(s.boardSeatNo)}
                                </td>
                                <td className="px-4 py-2.5 font-black text-slate-900 tabular-nums">
                                  {s.displayPct != null ? `${s.displayPct}%` : "—"}
                                </td>
                                <td className="px-4 py-2.5">
                                  <span className={`font-extrabold ${g.color}`}>{g.label}</span>
                                </td>
                                <td className="px-4 py-2.5">
                                  <span
                                    className={cn(
                                      "inline-flex rounded-full px-2 py-0.5 text-xs font-bold",
                                      s.resultStatus === "pass"
                                        ? "bg-emerald-50 text-emerald-800"
                                        : s.resultStatus === "fail"
                                          ? "bg-rose-50 text-rose-700"
                                          : "bg-amber-50 text-amber-800",
                                    )}
                                  >
                                    {resultStatus(s.displayPct)}
                                  </span>
                                </td>
                                <td className="px-4 py-2.5">
                                  {ms ? (
                                    <a
                                      href={`/api/uploads/${ms}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-xs font-bold text-sky-700 hover:underline"
                                    >
                                      {t("boardRecords.view")}
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <TablePagination
                      page={tablePage}
                      total={tableRows.length}
                      onPageChange={setTablePage}
                    />
                  </Card>
                )}
              </>
            )}

            <GradeLegend />

            {/* Optional CSV Quick Paste */}
            <Card className="overflow-hidden rounded-2xl border-slate-200/90">
              <button
                type="button"
                onClick={() => setShowImport((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                <span className="flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-teal-700" />
                  {t("boardRecords.hubMoreImport")}
                </span>
                {showImport ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </button>
              {showImport && (
                <div className="space-y-3 border-t border-slate-100 px-4 py-3">
                  <p className="text-xs text-slate-500">{t("boardRecords.importDesc")}</p>
                  <textarea
                    className="h-28 w-full rounded-xl border border-slate-300 p-3 font-mono text-xs focus:border-teal-600 focus:outline-none"
                    placeholder={`section,roll,firstName,surname,seat,percentage,year\nA,1,REHAN,PATEL,A1234567,72.5,2025`}
                    value={importCsv}
                    onChange={(e) => setImportCsv(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void runImport()}
                    loading={importing}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {importing ? t("boardRecords.importing") : t("boardRecords.importBtn")}
                  </Button>
                </div>
              )}
            </Card>
          </>
        )}
      </div>
    </PageShell>
  );
}

export default function BoardRecordsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading…</div>}>
      <BoardRecordsContent />
    </Suspense>
  );
}
