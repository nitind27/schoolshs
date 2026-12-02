"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Award,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Filter,
  History,
  LayoutList,
  PenLine,
  RefreshCw,
  Search,
  ShieldCheck,
  Table2,
  Trash2,
  UserCog,
  UserX,
  Users,
  X,
} from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InfoModal } from "@/components/ui/info-modal";
import { Spinner } from "@/components/ui/loader";
import { useT } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";

type ChangeDetailLine = {
  field: string;
  from: string;
  to: string;
};

type ChangeRow = {
  id: string;
  createdAt: string;
  actorName: string;
  actorRole: string;
  kind: string;
  action: string;
  targetId: string;
  targetLabel: string;
  summary: string;
  details: ChangeDetailLine[];
};

type SummaryStats = {
  total: number;
  student: number;
  marks: number;
};

type KindFilter = "all" | "student" | "marks";
type ActionFilter = "all" | "update" | "deactivate" | "activate" | "delete";
type DaysFilter = "" | "1" | "7" | "30";
type ViewMode = "feed" | "table";

function roleLabel(role: string): string {
  const r = role.toLowerCase();
  if (r === "school_admin") return "આચાર્ય / Admin";
  if (r === "supervisor") return "સુપરવાઇઝર";
  if (r === "clerk") return "ક્લાર્ક";
  if (r === "teacher") return "શિક્ષક";
  if (r === "super_admin") return "સુપર એડમિન";
  return role || "સ્ટાફ";
}

function actionMeta(action: string, kind: string) {
  const a = action.toLowerCase();
  if (a === "delete") {
    return {
      label: "કાઢી નાખેલ",
      badgeCls: "border-rose-200 bg-rose-50 text-rose-800",
      dotCls: "bg-rose-500 ring-rose-100 text-white",
      Icon: Trash2,
    };
  }
  if (a === "deactivate") {
    return {
      label: "નિષ્ક્રિય",
      badgeCls: "border-amber-200 bg-amber-50 text-amber-900",
      dotCls: "bg-amber-500 ring-amber-100 text-white",
      Icon: UserX,
    };
  }
  if (a === "activate") {
    return {
      label: "પુનઃ સક્રિય",
      badgeCls: "border-emerald-200 bg-emerald-50 text-emerald-800",
      dotCls: "bg-emerald-600 ring-emerald-100 text-white",
      Icon: CheckCircle2,
    };
  }
  if (kind === "marks") {
    return {
      label: "માર્ક્સ સુધારો",
      badgeCls: "border-indigo-200 bg-indigo-50 text-indigo-900",
      dotCls: "bg-indigo-600 ring-indigo-100 text-white",
      Icon: Award,
    };
  }
  return {
    label: "વિગત સુધારો",
    badgeCls: "border-teal-200 bg-teal-50 text-teal-900",
    dotCls: "bg-[#0f294a] ring-sky-100 text-white",
    Icon: PenLine,
  };
}

function relativeTimeLabel(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "હમણાં જ";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} મિનિટ પહેલાં`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} કલાક પહેલાં`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days} દિવસ પહેલાં`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function dateBucketLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startRow = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startToday - startRow) / (24 * 60 * 60 * 1000));
  if (dayDiff === 0) return "આજે";
  if (dayDiff === 1) return "ગઈકાલે";
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function splitChangeArrow(text: string): { left: string; right: string } | null {
  const idx = text.indexOf("→");
  if (idx < 0) return null;
  return {
    left: text.slice(0, idx).trim(),
    right: text.slice(idx + 1).trim(),
  };
}

export default function ChangeLogPage() {
  const t = useT();
  const [kind, setKind] = useState<KindFilter>("all");
  const [actionFilter, setActionFilter] = useState<ActionFilter>("all");
  const [daysFilter, setDaysFilter] = useState<DaysFilter>("");
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("feed");

  const [rows, setRows] = useState<ChangeRow[]>([]);
  const [summary, setSummary] = useState<SummaryStats>({
    total: 0,
    student: 0,
    marks: 0,
  });
  const [loading, setLoading] = useState(true);
  const [selectedRow, setSelectedRow] = useState<ChangeRow | null>(null);
  const requestSeq = useRef(0);

  useEffect(() => {
    const tmr = window.setTimeout(() => setQ(searchInput.trim()), 250);
    return () => window.clearTimeout(tmr);
  }, [searchInput]);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (kind !== "all") params.set("kind", kind);
      if (actionFilter !== "all") params.set("action", actionFilter);
      if (daysFilter) params.set("days", daysFilter);
      if (q) params.set("q", q);
      const res = await fetch(`/api/activity/changes?${params}`, { cache: "no-store" });
      const data = await res.json();
      if (seq !== requestSeq.current) return;
      setRows(res.ok ? data.changes || [] : []);
      if (res.ok && data.summary) {
        setSummary(data.summary);
      }
    } catch {
      if (seq === requestSeq.current) setRows([]);
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [kind, actionFilter, daysFilter, q]);

  useEffect(() => {
    const tmr = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(tmr);
  }, [load]);

  const uniqueActors = useMemo(() => {
    return new Set(rows.map((r) => r.actorName.trim()).filter(Boolean)).size;
  }, [rows]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, ChangeRow[]>();
    for (const row of rows) {
      const key = dateBucketLabel(row.createdAt);
      const list = groups.get(key) || [];
      list.push(row);
      groups.set(key, list);
    }
    return [...groups.entries()];
  }, [rows]);

  const exportCsv = () => {
    if (!rows.length) return;
    const csv = [
      ["Date Time", "Actor", "Role", "Kind", "Action", "Target", "Summary"],
      ...rows.map((r) => [
        formatDateTime(r.createdAt),
        r.actorName,
        roleLabel(r.actorRole),
        r.kind,
        r.action,
        r.targetLabel,
        r.summary,
      ]),
    ]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }),
    );
    link.download = `activity-changes-${kind}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <PageShell
      title={t("changeLog.title")}
      subtitle={t("changeLog.subtitle")}
      icon={<History className="h-5 w-5" />}
      breadcrumbs={[
        { label: t("nav.dashboard"), href: "/dashboard" },
        { label: t("changeLog.title") },
      ]}
      actions={
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!rows.length}
            onClick={exportCsv}
            className="w-full sm:w-auto"
          >
            <Download className="h-3.5 w-3.5" />
            CSV એક્સપોર્ટ
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void load()}
            className="w-full sm:w-auto"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            રિફ્રેશ
          </Button>
        </div>
      }
    >
      <div className="space-y-4 pb-10">
        {/* Royal Navy Audit & Activity Command Hero */}
        <section
          className="relative overflow-hidden rounded-2xl border border-[#0f294a]/25 p-4 sm:p-5 text-white shadow-lg"
          style={{
            background:
              "radial-gradient(ellipse 65% 90% at 100% 0%, rgb(20 184 166 / 0.24), transparent 55%), radial-gradient(ellipse 55% 75% at 0% 100%, rgb(245 158 11 / 0.14), transparent 55%), linear-gradient(135deg, #08172b 0%, #0f294a 58%, #0d4a5a 100%)",
          }}
        >
          <div className="grid gap-4 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                ઓડિટ ટ્રેઇલ અને સુરક્ષા લોગ
              </span>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
                શાળા ફેરફાર અને માર્ક્સ એક્ટિવિટી મોનિટર
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed max-w-xl">
                દરેક વિદ્યાર્થીની માહિતી, સ્ટેટસ ફેરફાર અને પરીક્ષાના માર્ક્સમાં થયેલા સુધારા કોણે, ક્યારે અને શું બદલ્યું તેના સંપૂર્ણ જૂના-નવા રેકોર્ડ (Diff) સાથે.
              </p>

              <div className="flex flex-wrap gap-1.5 pt-1">
                <Link
                  href="/students"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-100 hover:bg-white/20 transition"
                >
                  <Users className="h-3.5 w-3.5 text-amber-300" />
                  વિદ્યાર્થી ડિરેક્ટરી
                </Link>
                <Link
                  href="/results"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-100 hover:bg-white/20 transition"
                >
                  <ClipboardList className="h-3.5 w-3.5 text-emerald-300" />
                  પરિણામ હબ
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  કુલ ફેરફારો
                </span>
                <strong className="mt-0.5 block text-lg font-black text-amber-300">
                  {summary.total.toLocaleString("en-IN")}
                </strong>
                <span className="block text-[10px] text-sky-200">કુલ નોંધ</span>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  વિદ્યાર્થી સુધારા
                </span>
                <strong className="mt-0.5 block text-lg font-black text-white">
                  {summary.student.toLocaleString("en-IN")}
                </strong>
                <span className="block text-[10px] text-teal-200">પ્રોફાઈલ / GR</span>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  માર્ક્સ ફેરફાર
                </span>
                <strong className="mt-0.5 block text-lg font-black text-sky-200">
                  {summary.marks.toLocaleString("en-IN")}
                </strong>
                <span className="block text-[10px] text-indigo-200">પરીક્ષા એન્ટ્રી</span>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  હાલની યાદી
                </span>
                <strong className="mt-0.5 block text-lg font-black text-emerald-300">
                  {rows.length.toLocaleString("en-IN")}
                </strong>
                <span className="block text-[10px] text-emerald-200">
                  {uniqueActors} સ્ટાફ સક્રિય
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Filter & View Toolbar */}
        <Card className="overflow-hidden rounded-2xl border-slate-200/90 shadow-sm">
          <div className="p-3 sm:p-4 space-y-3">
            {/* Row 1: Search + View Switcher + Kind Tabs */}
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 w-full sm:w-auto">
                {(
                  [
                    { id: "all" as const, label: "બધા ફેરફાર", count: summary.total },
                    { id: "student" as const, label: "વિદ્યાર્થી", count: summary.student },
                    { id: "marks" as const, label: "માર્ક્સ", count: summary.marks },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setKind(item.id)}
                    className={cn(
                      "flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition",
                      kind === item.id
                        ? "bg-[#0f294a] text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    <span>{item.label}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.2 text-[10px] tabular-nums",
                        kind === item.id
                          ? "bg-white/20 text-amber-300"
                          : "bg-slate-200/80 text-slate-700",
                      )}
                    >
                      {item.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex flex-1 flex-wrap items-center gap-2 lg:justify-end">
                <div className="relative flex-1 min-w-[12rem] lg:max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    placeholder="વિદ્યાર્થી, સ્ટાફ કે વિગત શોધો..."
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    className="w-full h-9 pl-9 pr-8 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput("");
                        setQ("");
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                  <button
                    type="button"
                    onClick={() => setViewMode("feed")}
                    className={cn(
                      "inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition",
                      viewMode === "feed"
                        ? "bg-teal-700 text-white"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    <LayoutList className="h-3.5 w-3.5" />
                    ટાઈમલાઈન
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("table")}
                    className={cn(
                      "inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition",
                      viewMode === "table"
                        ? "bg-teal-700 text-white"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    ટેબલ
                  </button>
                </div>
              </div>
            </div>

            {/* Row 2: Action Type & Timeframe Quick Pills */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 mr-1">
                  <Filter className="h-3 w-3" />
                  ક્રિયા:
                </span>
                {(
                  [
                    { id: "all" as const, label: "બધી" },
                    { id: "update" as const, label: "સુધારા" },
                    { id: "deactivate" as const, label: "નિષ્ક્રિય" },
                    { id: "activate" as const, label: "સક્રિય" },
                    { id: "delete" as const, label: "કાઢી નાખેલ" },
                  ] as const
                ).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setActionFilter(a.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition",
                      actionFilter === a.id
                        ? "border-transparent bg-teal-600 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-300",
                    )}
                  >
                    {a.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 mr-1">
                  <CalendarClock className="h-3 w-3" />
                  સમય:
                </span>
                {(
                  [
                    { id: "" as const, label: "બધો સમય" },
                    { id: "1" as const, label: "આજે (24h)" },
                    { id: "7" as const, label: "7 દિવસ" },
                    { id: "30" as const, label: "30 દિવસ" },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id || "all-days"}
                    type="button"
                    onClick={() => setDaysFilter(d.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition",
                      daysFilter === d.id
                        ? "border-transparent bg-[#0f294a] text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
                    )}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>

        {/* Content Area */}
        {loading ? (
          <Card className="flex h-56 items-center justify-center rounded-2xl">
            <Spinner size="lg" />
          </Card>
        ) : rows.length === 0 ? (
          <Card className="rounded-2xl border-dashed border-2 border-slate-200 py-14 px-4 text-center space-y-2">
            <Activity className="mx-auto h-10 w-10 text-slate-300" />
            <p className="text-sm font-bold text-slate-600">{t("changeLog.empty")}</p>
            {(kind !== "all" || actionFilter !== "all" || daysFilter || q) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setKind("all");
                  setActionFilter("all");
                  setDaysFilter("");
                  setSearchInput("");
                  setQ("");
                }}
              >
                બધા ફિલ્ટર સાફ કરો
              </Button>
            )}
          </Card>
        ) : viewMode === "feed" ? (
          /* VISUAL TIMELINE FEED */
          <div className="space-y-5">
            {groupedByDate.map(([dateHeading, items]) => (
              <section key={dateHeading} className="space-y-2.5">
                <div className="flex items-center gap-2 px-1">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-black text-[#0f294a] shadow-2xs">
                    <Clock className="h-3.5 w-3.5 text-teal-600" />
                    {dateHeading}
                  </span>
                  <span className="text-[11px] font-bold text-slate-400">
                    {items.length} નોંધ
                  </span>
                  <div className="h-px flex-1 bg-slate-200/80" />
                </div>

                <div className="space-y-2.5 pl-2 sm:pl-4 border-l-2 border-slate-200 ml-3 sm:ml-4">
                  {items.map((row) => {
                    const meta = actionMeta(row.action, row.kind);
                    const Icon = meta.Icon;
                    const isDeleted = row.action.toLowerCase() === "delete";
                    const previewLines = row.details.length
                      ? row.details.slice(0, 4)
                      : row.summary
                          .split(";")
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .slice(0, 4)
                          .map((line) => ({ field: "", from: "", to: line }));

                    return (
                      <article
                        key={row.id}
                        className="relative rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-2xs hover:border-teal-300 hover:shadow-md transition-all"
                      >
                        {/* Timeline node dot */}
                        <span
                          className={cn(
                            "absolute -left-[1.35rem] sm:-left-[1.6rem] top-4 inline-flex h-6 w-6 items-center justify-center rounded-full ring-4 shadow-xs",
                            meta.dotCls,
                          )}
                        >
                          <Icon className="h-3 w-3" />
                        </span>

                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold",
                                  meta.badgeCls,
                                )}
                              >
                                {meta.label}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                <UserCog className="h-3 w-3 text-slate-500" />
                                {row.actorName}
                              </span>
                              <span className="text-[10px] font-semibold text-slate-400">
                                · {roleLabel(row.actorRole)}
                              </span>
                            </div>

                            <div>
                              {isDeleted ? (
                                <span className="text-sm font-black text-rose-800">
                                  {row.targetLabel}
                                </span>
                              ) : (
                                <Link
                                  href={`/students/${row.targetId}`}
                                  className="inline-flex items-center gap-1 text-sm sm:text-base font-black text-[#0f294a] hover:text-teal-700 hover:underline"
                                >
                                  {row.targetLabel}
                                  <ExternalLink className="h-3 w-3 opacity-60" />
                                </Link>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="text-right">
                              <span className="block text-[11px] font-extrabold text-slate-700">
                                {relativeTimeLabel(row.createdAt)}
                              </span>
                              <span className="block text-[10px] text-slate-400 tabular-nums">
                                {formatDateTime(row.createdAt)}
                              </span>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 px-2.5 text-xs border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100"
                              onClick={() => setSelectedRow(row)}
                            >
                              <Eye className="h-3.5 w-3.5 text-sky-600" />
                              <span className="hidden sm:inline">Diff જુઓ</span>
                            </Button>
                          </div>
                        </div>

                        {/* Visual Field Diff Preview Chips */}
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {previewLines.map((line, idx) => {
                            if (line.field && (line.from || line.to)) {
                              const arrow = !line.from && line.to ? splitChangeArrow(line.to) : null;
                              return (
                                <div
                                  key={`${line.field}-${idx}`}
                                  className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-1 text-[11px]"
                                >
                                  <span className="font-extrabold text-slate-700">
                                    {line.field}:
                                  </span>
                                  {arrow ? (
                                    <>
                                      <span className="rounded bg-rose-50 px-1.5 py-0.2 text-rose-700 line-through">
                                        {arrow.left}
                                      </span>
                                      <ArrowRight className="h-3 w-3 text-slate-400" />
                                      <span className="rounded bg-emerald-50 px-1.5 py-0.2 font-bold text-emerald-800">
                                        {arrow.right}
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      {line.from && (
                                        <span className="rounded bg-rose-50 px-1.5 py-0.2 text-rose-700 line-through">
                                          {line.from}
                                        </span>
                                      )}
                                      {line.from && line.to && (
                                        <ArrowRight className="h-3 w-3 text-slate-400" />
                                      )}
                                      {line.to && (
                                        <span className="rounded bg-emerald-50 px-1.5 py-0.2 font-bold text-emerald-800">
                                          {line.to}
                                        </span>
                                      )}
                                    </>
                                  )}
                                </div>
                              );
                            }
                            return (
                              <span
                                key={`${line.to}-${idx}`}
                                className="inline-flex rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700"
                              >
                                {line.to}
                              </span>
                            );
                          })}
                          {row.details.length > 4 && (
                            <button
                              type="button"
                              onClick={() => setSelectedRow(row)}
                              className="inline-flex items-center rounded-xl border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-extrabold text-teal-800 hover:bg-teal-100"
                            >
                              +{row.details.length - 4} વધુ જુઓ
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          /* AUDIT TABLE VIEW */
          <Card className="overflow-hidden rounded-2xl border-slate-200/90 shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-sm">
                <thead className="bg-slate-50 text-left text-xs font-extrabold uppercase tracking-wide text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">{t("changeLog.when")}</th>
                    <th className="px-4 py-3">{t("changeLog.who")}</th>
                    <th className="px-4 py-3">{t("changeLog.kind")}</th>
                    <th className="px-4 py-3">{t("changeLog.what")}</th>
                    <th className="px-4 py-3 text-right">વિગત</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => {
                    const meta = actionMeta(row.action, row.kind);
                    const isDeleted = row.action.toLowerCase() === "delete";
                    return (
                      <tr key={row.id} className="align-top hover:bg-slate-50/70 transition">
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 tabular-nums">
                          <div className="font-bold text-slate-800">
                            {relativeTimeLabel(row.createdAt)}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {formatDateTime(row.createdAt)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{row.actorName}</div>
                          <div className="text-[11px] font-semibold text-slate-500">
                            {roleLabel(row.actorRole)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold",
                              meta.badgeCls,
                            )}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 max-w-md">
                          {isDeleted ? (
                            <span className="font-bold text-rose-800">{row.targetLabel}</span>
                          ) : (
                            <Link
                              href={`/students/${row.targetId}`}
                              className="font-bold text-[#0f294a] hover:text-teal-700 hover:underline"
                            >
                              {row.targetLabel}
                            </Link>
                          )}
                          <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">
                            {row.summary}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100"
                            onClick={() => setSelectedRow(row)}
                          >
                            <Eye className="h-3.5 w-3.5 text-sky-600" />
                            Diff
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      {/* Field-by-Field Diff Inspector Modal */}
      <InfoModal
        isOpen={Boolean(selectedRow)}
        onClose={() => setSelectedRow(null)}
        title={selectedRow?.targetLabel || "ફેરફાર વિગત"}
        eyebrow={
          selectedRow
            ? `${selectedRow.actorName} · ${formatDateTime(selectedRow.createdAt)}`
            : undefined
        }
        wide
      >
        {selectedRow && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-gradient-to-br from-[#08172b] via-[#0f294a] to-[#0d4a5a] p-4 text-white flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold text-amber-300">
                  {actionMeta(selectedRow.action, selectedRow.kind).label}
                </p>
                <p className="text-base font-black text-white mt-0.5">
                  {selectedRow.targetLabel}
                </p>
                <p className="text-xs text-sky-200 mt-0.5">
                  બદલનાર: <strong className="text-white">{selectedRow.actorName}</strong> (
                  {roleLabel(selectedRow.actorRole)})
                </p>
              </div>
              <span className="rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-white tabular-nums">
                {formatDateTime(selectedRow.createdAt)}
              </span>
            </div>

            {selectedRow.details.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-black text-slate-700">
                  ફીલ્ડ પ્રમાણે જૂનું → નવું ({selectedRow.details.length} ફેરફાર)
                </p>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden">
                  {selectedRow.details.map((line, i) => {
                    const arrow = !line.from && line.to ? splitChangeArrow(line.to) : null;
                    const oldVal = arrow ? arrow.left : line.from || "—";
                    const newVal = arrow ? arrow.right : line.to || "—";
                    return (
                      <div
                        key={`${line.field}-${i}`}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 text-xs items-center"
                      >
                        <div className="sm:col-span-4 font-extrabold text-slate-800">
                          {line.field || "Change"}
                        </div>
                        <div className="sm:col-span-8 flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-rose-50 border border-rose-200 px-2 py-1 text-rose-800 line-through break-all">
                            {oldVal}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-1 font-bold text-emerald-900 break-all">
                            {newVal}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-800">
                <p className="text-xs font-bold text-slate-500 mb-1">સારાંશ</p>
                <p>{selectedRow.summary}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              {selectedRow.action.toLowerCase() !== "delete" ? (
                <Link href={`/students/${selectedRow.targetId}`}>
                  <Button type="button" size="sm">
                    <ExternalLink className="h-3.5 w-3.5" />
                    વિદ્યાર્થી પ્રોફાઈલ ખોલો
                  </Button>
                </Link>
              ) : (
                <span className="text-xs font-semibold text-rose-700">
                  આ વિદ્યાર્થી રેકોર્ડ કાઢી નાખવામાં આવ્યો છે
                </span>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSelectedRow(null)}
              >
                બંધ કરો
              </Button>
            </div>
          </div>
        )}
      </InfoModal>
    </PageShell>
  );
}
