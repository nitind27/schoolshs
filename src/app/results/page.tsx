"use client";

import { PageLoader } from "@/components/ui/loader";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Select } from "@/components/ui/select";
import { ReleaseResultLinkButton } from "@/components/results/release-result-link-button";
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  Filter,
  GraduationCap,
  KeyRound,
  Printer,
  QrCode,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { FINANCIAL_YEARS, DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";
import { useT } from "@/i18n/locale-provider";

type ClassStats = {
  total: number;
  boys: number;
  girls: number;
  pass: number;
  fail: number;
  pending: number;
  boysPass: number;
  girlsPass: number;
  passPercent: number;
};

type ClassRow = {
  id: string;
  name: string;
  standard: string;
  section: string;
  academicYear: string;
  studentCount: number;
  classTeacher?: { firstName: string; lastName: string } | null;
  examId?: string | null;
  isPublished?: boolean;
  isHomeroom?: boolean;
  canEnterMarks?: boolean;
  subjects?: string[];
  stats?: ClassStats;
};

type StatusFilter = "all" | "published" | "inProgress" | "notStarted";

function stdOrder(std: string): number {
  const s = String(std || "").trim();
  if (/bal|બાળ|બાલ/i.test(s)) return 0;
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : 99;
}

export default function ResultsPage() {
  const t = useT();
  const [academicYear, setAcademicYear] = useState(DEFAULT_ACADEMIC_YEAR);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loadedYear, setLoadedYear] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [stdFilter, setStdFilter] = useState<string>("all");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/results/class-overview?academicYear=${encodeURIComponent(academicYear)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        setClasses(Array.isArray(d?.classes) ? d.classes : []);
        setLoadedYear(academicYear);
      })
      .catch(() => {
        if (!cancelled) {
          setClasses([]);
          setLoadedYear(academicYear);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [academicYear]);

  const loading = loadedYear !== academicYear;

  const summary = useMemo(() => {
    let totalStudents = 0;
    let published = 0;
    let inProgress = 0;
    let notStarted = 0;
    let boys = 0;
    let girls = 0;
    let pass = 0;
    let fail = 0;
    let pending = 0;
    for (const c of classes) {
      totalStudents += c.stats?.total ?? c.studentCount ?? 0;
      boys += c.stats?.boys ?? 0;
      girls += c.stats?.girls ?? 0;
      pass += c.stats?.pass ?? 0;
      fail += c.stats?.fail ?? 0;
      pending += c.stats?.pending ?? 0;
      if (c.isPublished) published += 1;
      else if (c.examId) inProgress += 1;
      else notStarted += 1;
    }
    const decided = pass + fail;
    return {
      totalClasses: classes.length,
      totalStudents,
      published,
      inProgress,
      notStarted,
      boys,
      girls,
      pass,
      fail,
      pending,
      passPercent: decided > 0 ? Math.round((pass / decided) * 1000) / 10 : 0,
    };
  }, [classes]);

  const standards = useMemo(() => {
    const uniq = Array.from(new Set(classes.map((c) => c.standard).filter(Boolean)));
    return uniq.sort((a, b) => stdOrder(a) - stdOrder(b));
  }, [classes]);

  const filteredClasses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classes.filter((c) => {
      if (stdFilter !== "all" && c.standard !== stdFilter) return false;
      if (statusFilter === "published" && !c.isPublished) return false;
      if (statusFilter === "inProgress" && (c.isPublished || !c.examId)) return false;
      if (statusFilter === "notStarted" && (c.isPublished || Boolean(c.examId))) return false;
      if (!q) return true;
      const teacher = c.classTeacher
        ? `${c.classTeacher.firstName} ${c.classTeacher.lastName}`.toLowerCase()
        : "";
      return (
        c.name.toLowerCase().includes(q) ||
        c.standard.toLowerCase().includes(q) ||
        c.section.toLowerCase().includes(q) ||
        teacher.includes(q) ||
        (c.subjects || []).some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [classes, search, statusFilter, stdFilter]);

  const grouped = useMemo(() => {
    return filteredClasses.reduce<Record<string, ClassRow[]>>((acc, c) => {
      if (!acc[c.standard]) acc[c.standard] = [];
      acc[c.standard].push(c);
      return acc;
    }, {});
  }, [filteredClasses]);

  const tools = [
    {
      href: "/results/term",
      icon: ClipboardCheck,
      title: t("results.hubEnterMarks"),
      desc: t("results.hubEnterMarksDesc"),
      badge: "Marks Entry",
      iconGrad: "from-teal-500 to-emerald-600",
      cardCls: "border-teal-200/80 bg-gradient-to-br from-teal-50/80 via-white to-white hover:border-teal-300",
    },
    {
      href: "/results/marks-sheet",
      icon: FileSpreadsheet,
      title: t("results.hubMarksSheet"),
      desc: t("results.hubMarksSheetDesc"),
      badge: "Std 9–12",
      iconGrad: "from-indigo-500 to-violet-600",
      cardCls: "border-indigo-200/80 bg-gradient-to-br from-indigo-50/80 via-white to-white hover:border-indigo-300",
    },
    {
      href: "/results/gun-patrak",
      icon: Printer,
      title: t("results.hubGunPatrak"),
      desc: t("results.hubGunPatrakDesc"),
      badge: "Print",
      iconGrad: "from-amber-500 to-orange-600",
      cardCls: "border-amber-200/80 bg-gradient-to-br from-amber-50/80 via-white to-white hover:border-amber-300",
    },
    {
      href: "/results/pass-fail",
      icon: Filter,
      title: t("results.hubPassFail"),
      desc: t("results.hubPassFailDesc"),
      badge: "Analytics",
      iconGrad: "from-emerald-500 to-green-600",
      cardCls: "border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 via-white to-white hover:border-emerald-300",
    },
    {
      href: "/results/print",
      icon: QrCode,
      title: "પ્રગતિપત્રક & QR",
      desc: "પ્રગતિપત્રક પ્રિન્ટ અને QR ચકાસણી",
      badge: "QR Verify",
      iconGrad: "from-sky-500 to-blue-600",
      cardCls: "border-sky-200/80 bg-gradient-to-br from-sky-50/80 via-white to-white hover:border-sky-300",
    },
    {
      href: "/results/marks-access",
      icon: KeyRound,
      title: "માર્ક્સ એક્સેસ હક્ક",
      desc: "શિક્ષકોને વિષયવાર માર્ક્સ પરવાનગી",
      badge: "Access",
      iconGrad: "from-rose-500 to-pink-600",
      cardCls: "border-rose-200/80 bg-gradient-to-br from-rose-50/80 via-white to-white hover:border-rose-300",
    },
    {
      href: "/results/attendance",
      icon: ClipboardList,
      title: "પરીક્ષા મુજબ હાજરી",
      desc: "પ્રથમ / દ્વિતીય સત્ર મુજબ કુલ અને હાજર દિવસ",
      badge: "Attendance",
      iconGrad: "from-cyan-500 to-teal-600",
      cardCls: "border-cyan-200/80 bg-gradient-to-br from-cyan-50/80 via-white to-white hover:border-cyan-300",
    },
    {
      href: "/results/requests",
      icon: Sparkles,
      title: "વિદ્યાર્થી માર્કશીટ વિનંતી",
      desc: "વિદ્યાર્થીઓની અસલ માર્કશીટ & પ્રમાણપત્ર વિનંતીઓ",
      badge: "Requests",
      iconGrad: "from-teal-500 to-cyan-600",
      cardCls: "border-teal-200/80 bg-gradient-to-br from-teal-50/80 via-white to-white hover:border-teal-300",
    },
  ];

  const statusTabs: { key: StatusFilter; label: string; count: number }[] = [
    { key: "all", label: "બધા વર્ગો", count: summary.totalClasses },
    { key: "published", label: "જાહેર (Published)", count: summary.published },
    { key: "inProgress", label: "પ્રગતિમાં (In Progress)", count: summary.inProgress },
    { key: "notStarted", label: "બાકી (Not Started)", count: summary.notStarted },
  ];

  return (
    <div className="space-y-5 animate-fade-in">
      {/* 1. Royal Navy Academic Command Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-[#0f294a]/40 border-t-[3px] border-t-orange-500 bg-gradient-to-br from-[#091d3a] via-[#0f294a] to-[#0e4a5c] p-5 sm:p-6 text-white shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <span className="h-12 w-12 rounded-2xl bg-white/12 border border-white/20 flex items-center justify-center shrink-0 shadow-xs">
              <GraduationCap className="h-6 w-6 text-amber-300" />
            </span>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200 mb-1.5">
                <Sparkles className="h-3 w-3" />
                પરીક્ષા અને પરિણામ કમાન્ડ • Exam &amp; Results Hub
              </div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                {t("results.hubTitle")}
              </h1>
              <p className="text-xs sm:text-sm text-slate-200 mt-0.5">
                {t("results.hubSubtitle")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="rounded-xl bg-white/95 border border-white/40 px-3 py-1.5 shadow-sm">
              <span className="block text-[10px] font-extrabold uppercase tracking-wide text-slate-500">
                શૈક્ષણિક વર્ષ
              </span>
              <Select
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                options={FINANCIAL_YEARS.map((y) => ({ value: y, label: y }))}
                emptyLabel=""
                className="h-7 w-32 border-0 bg-transparent p-0 text-sm font-black text-[#0f294a] focus:ring-0"
              />
            </div>
          </div>
        </div>

        {/* Live KPI Strip inside Hero */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5 tabular-nums">
          <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 backdrop-blur-xs">
            <div className="text-[11px] font-semibold text-slate-300">કુલ વર્ગો (Classes)</div>
            <div className="mt-0.5 text-xl font-black text-white">{summary.totalClasses}</div>
          </div>
          <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 backdrop-blur-xs">
            <div className="text-[11px] font-semibold text-slate-300">કુલ વિદ્યાર્થીઓ</div>
            <div className="mt-0.5 text-xl font-black text-sky-200">
              {summary.totalStudents.toLocaleString("en-IN")}
            </div>
            <div className="text-[10px] font-bold text-slate-300">
              કુમાર {summary.boys.toLocaleString("en-IN")} • કન્યા {summary.girls.toLocaleString("en-IN")}
            </div>
          </div>
          <div className="rounded-xl bg-emerald-500/20 border border-emerald-300/30 px-3.5 py-2.5 backdrop-blur-xs">
            <div className="text-[11px] font-semibold text-emerald-100">કુલ પાસ (Pass)</div>
            <div className="mt-0.5 text-xl font-black text-emerald-200">
              {summary.pass.toLocaleString("en-IN")}
            </div>
            <div className="text-[10px] font-bold text-emerald-100/80">
              પાસ ટકાવારી: {summary.passPercent}%
            </div>
          </div>
          <div className="rounded-xl bg-rose-500/20 border border-rose-300/30 px-3.5 py-2.5 backdrop-blur-xs">
            <div className="text-[11px] font-semibold text-rose-100">કુલ નાપાસ (Fail)</div>
            <div className="mt-0.5 text-xl font-black text-rose-200">
              {summary.fail.toLocaleString("en-IN")}
            </div>
            <div className="text-[10px] font-bold text-rose-100/80">
              મૂલ્યાંકન બાકી: {summary.pending.toLocaleString("en-IN")}
            </div>
          </div>
          <div className="rounded-xl bg-emerald-500/20 border border-emerald-300/30 px-3.5 py-2.5 backdrop-blur-xs">
            <div className="text-[11px] font-semibold text-emerald-100">પરિણામ જાહેર (વર્ગો)</div>
            <div className="mt-0.5 text-xl font-black text-emerald-200">{summary.published}</div>
          </div>
          <div className="rounded-xl bg-amber-500/20 border border-amber-300/30 px-3.5 py-2.5 backdrop-blur-xs">
            <div className="text-[11px] font-semibold text-amber-100">પ્રગતિમાં / બાકી (વર્ગો)</div>
            <div className="mt-0.5 text-xl font-black text-amber-200">
              {summary.inProgress} / {summary.notStarted}
            </div>
          </div>
        </div>
      </section>

      {/* 2. 6-Tile Result Tools Launchpad */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {tools.map((tool) => {
          const Icon = tool.icon;
          return (
            <Link
              key={tool.href}
              href={tool.href}
              className={`group rounded-2xl border p-4 flex items-center gap-3.5 shadow-2xs hover:shadow-md hover:-translate-y-0.5 transition-all ${tool.cardCls}`}
            >
              <span
                className={`h-11 w-11 rounded-xl bg-gradient-to-br ${tool.iconGrad} text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-extrabold text-sm text-slate-900 truncate">{tool.title}</p>
                  <span className="rounded-full bg-white/90 border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 shrink-0">
                    {tool.badge}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5 line-clamp-2 leading-snug">
                  {tool.desc}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-slate-800 shrink-0 transition-colors" />
            </Link>
          );
        })}
      </section>

      {/* Workflow Hint Banner */}
      <div className="rounded-2xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs sm:text-sm text-sky-950 flex items-start gap-2.5">
        <Printer className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
        <p className="font-medium leading-relaxed">{t("results.hubFlowHint")}</p>
      </div>

      {/* 3. Search, Status Filter Pills & Standard Chips */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="વર્ગ, ધોરણ, શિક્ષક કે વિષય લખીને શોધો..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 focus:bg-white pl-10 pr-9 py-2 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0f294a]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label="Clear filter"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {statusTabs.map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold border transition-all ${
                    active
                      ? "bg-[#0f294a] text-white border-[#0f294a] shadow-xs"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-black tabular-nums ${
                      active ? "bg-white/20 text-white" : "bg-white text-slate-800 border border-slate-200"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {standards.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <span className="text-[11px] font-bold text-slate-500 mr-1">ધોરણ ફિલ્ટર:</span>
            <button
              type="button"
              onClick={() => setStdFilter("all")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition-colors ${
                stdFilter === "all"
                  ? "bg-teal-600 text-white border-teal-600"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              બધા
            </button>
            {standards.map((std) => (
              <button
                key={std}
                type="button"
                onClick={() => setStdFilter(std)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition-colors ${
                  stdFilter === std
                    ? "bg-teal-600 text-white border-teal-600"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                ધો. {std}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 4. Class-Wise Results Grid */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-black text-slate-900">
            {t("results.hubClassesTitle")}
          </h2>
          <span className="text-xs font-bold text-slate-500 tabular-nums">
            {filteredClasses.length} વર્ગ દેખાય છે
          </span>
        </div>

        {loading ? (
          <PageLoader />
        ) : classes.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500 shadow-xs">
            <BookOpen className="h-12 w-12 mx-auto mb-3 text-slate-300" />
            <p className="font-semibold">{t("results.noClasses")}</p>
            <Link
              href="/classes"
              className="mt-3 inline-flex items-center gap-1 rounded-xl bg-[#0f294a] px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              {t("classes.addClass")}
            </Link>
          </div>
        ) : filteredClasses.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500 shadow-xs space-y-2">
            <p className="text-sm font-bold text-slate-700">
              આ ફિલ્ટર માટે કોઈ વર્ગ મળ્યો નથી.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setStatusFilter("all");
                setStdFilter("all");
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3.5 py-1.5 text-xs font-bold text-slate-800"
            >
              બધા ફિલ્ટર સાફ કરો
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {Object.keys(grouped)
              .sort((a, b) => stdOrder(a) - stdOrder(b))
              .map((std) => (
                <div key={std} className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-800 flex items-center gap-2">
                      <span className="h-7 w-7 rounded-lg bg-[#0f294a] text-white flex items-center justify-center">
                        <Award className="h-4 w-4 text-amber-300" />
                      </span>
                      {t("results.classLabel", { standard: std })}
                    </h3>
                    <span className="text-xs font-bold text-slate-500 tabular-nums">
                      {grouped[std].length} વર્ગ
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {grouped[std].map((cls) => {
                      const stripeCls = cls.isPublished
                        ? "bg-emerald-500"
                        : cls.examId
                          ? "bg-amber-500"
                          : "bg-slate-300";
                      const st = cls.stats;
                      const stTotal = st?.total ?? cls.studentCount ?? 0;
                      const stPass = st?.pass ?? 0;
                      const stFail = st?.fail ?? 0;
                      const stPending = st?.pending ?? stTotal;
                      const stDecided = stPass + stFail;
                      const pctOf = (n: number) =>
                        stTotal > 0 ? Math.round((n / stTotal) * 1000) / 10 : 0;

                      return (
                        <article
                          key={cls.id}
                          className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs hover:border-blue-300 hover:shadow-md transition-all flex flex-col justify-between"
                        >
                          <div className={`h-1.5 w-full ${stripeCls}`} />

                          <div className="p-4 space-y-3 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <Link href={`/results/class/${cls.id}`} className="min-w-0 flex-1">
                                <h4 className="font-black text-base text-slate-900 group-hover:text-[#0f294a] truncate">
                                  {cls.name}
                                </h4>
                                <p className="text-xs font-semibold text-slate-500 mt-0.5">
                                  {t("results.sectionLabel", { section: cls.section })} • {cls.academicYear}
                                </p>
                              </Link>

                              {cls.isPublished ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 shrink-0">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Published
                                </span>
                              ) : cls.examId ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 shrink-0">
                                  <Clock className="h-3 w-3" />
                                  {t("results.inProgress")}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 shrink-0">
                                  {t("results.notStarted")}
                                </span>
                              )}
                            </div>

                            {/* ── Card par j puri result details ── */}
                            <div className="grid grid-cols-3 gap-2 tabular-nums">
                              <div className="rounded-xl border border-blue-100 bg-blue-50/80 px-2 py-2 text-center">
                                <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-blue-600">
                                  <Users className="h-3 w-3" />
                                  કુલ વિદ્યાર્થી
                                </div>
                                <div className="text-xl font-black leading-tight text-blue-900">
                                  {stTotal}
                                </div>
                                <div className="text-[10px] font-bold text-blue-500">
                                  કુમાર {st?.boys ?? 0} • કન્યા {st?.girls ?? 0}
                                </div>
                              </div>
                              <div className="rounded-xl border border-emerald-100 bg-emerald-50/80 px-2 py-2 text-center">
                                <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-emerald-600">
                                  <CheckCircle2 className="h-3 w-3" />
                                  પાસ
                                </div>
                                <div className="text-xl font-black leading-tight text-emerald-800">
                                  {stPass}
                                </div>
                                <div className="text-[10px] font-bold text-emerald-600">
                                  {st?.passPercent ?? 0}% પાસ
                                </div>
                              </div>
                              <div className="rounded-xl border border-rose-100 bg-rose-50/80 px-2 py-2 text-center">
                                <div className="text-[10px] font-bold text-rose-600">
                                  નાપાસ
                                </div>
                                <div className="text-xl font-black leading-tight text-rose-800">
                                  {stFail}
                                </div>
                                <div className="text-[10px] font-bold text-amber-600">
                                  બાકી {stPending}
                                </div>
                              </div>
                            </div>

                            {stDecided > 0 ? (
                              <div>
                                <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className="bg-emerald-500 transition-all"
                                    style={{ width: `${pctOf(stPass)}%` }}
                                  />
                                  <div
                                    className="bg-rose-500 transition-all"
                                    style={{ width: `${pctOf(stFail)}%` }}
                                  />
                                  <div
                                    className="bg-amber-400 transition-all"
                                    style={{ width: `${pctOf(stPending)}%` }}
                                  />
                                </div>
                                <div className="mt-1 flex justify-between text-[10px] font-bold tabular-nums">
                                  <span className="text-emerald-700">● પાસ {stPass}</span>
                                  <span className="text-rose-700">● નાપાસ {stFail}</span>
                                  <span className="text-amber-700">● બાકી {stPending}</span>
                                </div>
                              </div>
                            ) : (
                              <p className="rounded-lg border border-amber-100 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800">
                                હજુ મૂલ્યાંકન બાકી છે — માર્ક્સ દાખલ થતાં જ પાસ/નાપાસ અહીં દેખાશે
                              </p>
                            )}

                            {/* કુમાર / કન્યા vigat */}
                            <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/60 px-2.5 py-2">
                              <div className="flex items-center gap-2 text-[11px] font-bold">
                                <span className="w-16 shrink-0 text-sky-700">
                                  👦 કુમાર
                                </span>
                                <div className="h-2 flex-1 overflow-hidden rounded-full bg-sky-100">
                                  <div
                                    className="h-full rounded-full bg-sky-500"
                                    style={{ width: `${pctOf(st?.boys ?? 0)}%` }}
                                  />
                                </div>
                                <span className="tabular-nums text-slate-800">
                                  {st?.boys ?? 0}
                                </span>
                                <span className="tabular-nums text-emerald-600">
                                  પાસ {st?.boysPass ?? 0}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 text-[11px] font-bold">
                                <span className="w-16 shrink-0 text-pink-700">
                                  👧 કન્યા
                                </span>
                                <div className="h-2 flex-1 overflow-hidden rounded-full bg-pink-100">
                                  <div
                                    className="h-full rounded-full bg-pink-500"
                                    style={{ width: `${pctOf(st?.girls ?? 0)}%` }}
                                  />
                                </div>
                                <span className="tabular-nums text-slate-800">
                                  {st?.girls ?? 0}
                                </span>
                                <span className="tabular-nums text-emerald-600">
                                  પાસ {st?.girlsPass ?? 0}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {cls.classTeacher && (
                                <span className="max-w-full truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                                  👩‍🏫 {cls.classTeacher.firstName} {cls.classTeacher.lastName}
                                </span>
                              )}
                              {cls.subjects?.length
                                ? cls.subjects.slice(0, 3).map((subj) => (
                                    <span
                                      key={subj}
                                      className="rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800"
                                    >
                                      {subj}
                                    </span>
                                  ))
                                : null}
                              {cls.subjects && cls.subjects.length > 3 && (
                                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                  +{cls.subjects.length - 3}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Direct Class Actions Footer */}
                          <div className="px-3.5 py-2.5 bg-slate-50/80 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                href={`/results/class/${cls.id}`}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0f294a] hover:bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white transition-colors"
                              >
                                ઓપન
                                <ChevronRight className="h-3 w-3" />
                              </Link>
                              {cls.canEnterMarks !== false && (
                                <Link
                                  href={`/results/term?classId=${cls.id}`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 px-2.5 py-1 text-[11px] font-bold text-teal-800 transition-colors"
                                >
                                  માર્ક્સ
                                </Link>
                              )}
                              {cls.examId ? (
                                <Link
                                  href={`/results/print?examId=${cls.examId}&classId=${cls.id}&mode=all`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 transition-colors"
                                >
                                  <Printer className="h-3 w-3" />
                                  પ્રિન્ટ
                                </Link>
                              ) : (
                                <Link
                                  href={`/results/gun-patrak?classId=${cls.id}`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 transition-colors"
                                >
                                  ગુણપત્રક
                                </Link>
                              )}
                            </div>

                            {cls.examId && (
                              <ReleaseResultLinkButton
                                examId={cls.examId}
                                classId={cls.id}
                                standard={cls.standard}
                                buttonLabel="એપ લિંક"
                                compact
                              />
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
