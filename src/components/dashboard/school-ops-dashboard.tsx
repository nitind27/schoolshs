"use client";

import { Spinner, PageLoader } from "@/components/ui/loader";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Users, FileCheck, CheckCircle, AlertCircle, Upload, Send, BookOpen, Briefcase, CreditCard, Star, CalendarDays, Award, Wallet, FileSpreadsheet, ClipboardCheck, Clock, BarChart3, Receipt, Landmark } from "lucide-react";
import Link from "next/link";
import { useT } from "@/i18n/locale-provider";
import {
  EMPTY_FILTERS,
  type DashboardFilterMeta,
  type DashboardFilterValues,
} from "@/components/dashboard/dashboard-filters";
import { DashboardHero } from "@/components/dashboard/dashboard-hero";
import { DashboardPrintReport } from "@/components/dashboard/dashboard-print-report";
import {
  GovCommandOverviewPanel,
  GovSchoolIdentityRibbon,
} from "@/components/dashboard/gov-command-panels";
import { GovStudentHub } from "@/components/dashboard/gov-student-hub";
import { GovStaffHub } from "@/components/dashboard/gov-staff-hub";
import { GovReportsHub } from "@/components/dashboard/gov-reports-hub";
import {
  GovInspectionPreviewModal,
  GovInspectionPrintReport,
  type GovCommandData,
} from "@/components/dashboard/gov-inspection-print";
import { DoughnutChart, VerticalBarChart, type ChartSegment } from "@/components/dashboard/charts";
import {
  DashboardDrillModal,
  type DrillDimension,
  type DrillTarget,
} from "@/components/dashboard/dashboard-drill-modal";
import {
  DashboardQuickListModal,
  type QuickListKind,
} from "@/components/dashboard/dashboard-quick-list-modal";
import {
  DashboardHrDataModal,
  type HrModalKind,
} from "@/components/dashboard/dashboard-hr-data-modal";
import {
  DashboardCommandCenter,
  type OpsOverview,
} from "@/components/dashboard/dashboard-command-center";
import { CATEGORY_CHART_COLORS, GENDER_CHART_COLORS, STATUS_CHART_COLORS } from "@/lib/dashboard-analytics";
import type { DashboardReportData } from "@/lib/dashboard-export";
import type { ExportStudentRow } from "@/lib/dashboard-student-export";
import {
  DEFAULT_EXPORT_OPTIONS,
  type DashboardExportOptions,
} from "@/lib/dashboard-export-options";
import { BirthdayCelebrationCard } from "@/components/dashboard/birthday-celebration";
import { DeactivationFeed } from "@/components/dashboard/deactivation-feed";
import { DashboardReportsPanel } from "@/components/dashboard/dashboard-reports-panel";
import { prefetchJson } from "@/lib/client-fetch-cache";
import "@/components/dashboard/dashboard.css";

interface Stats {
  total: number;
  totalClasses?: number;
  totalStaff?: number;
  staffTotalAll?: number;
  schoolName?: string;
  logoPath?: string | null;
  academicYear?: string | null;
  tagline?: string | null;
  byStatus: Record<string, number>;
  byCategory: { category: string; count: number }[];
  categoryChart?: { category: string; count: number; color: string }[];
  byStandard?: { standard: string; count: number }[];
  byClass?: { label: string; standard: string; section: string; count: number }[];
  byGender?: { male: number; female: number; other: number; total: number };
  admissions?: { pending: number; verified: number; rejected: number; total: number };
  admissionRecent?: {
    id: string;
    name: string;
    classLabel: string;
    category?: string | null;
    verifiedAt: string | null;
    verifiedBy: string;
  }[];
  staffByDesignation?: { designation: string; count: number }[];
  completionRate: number;
  filterMeta?: DashboardFilterMeta;
  recentSubmissions: {
    id: string;
    createdAt: string;
    totalCount: number;
    successCount: number;
    failedCount: number;
    status: string;
  }[];
}

const STATUS_KEYS = ["draft", "ready", "pending", "submitted", "approved", "rejected"] as const;

type MainTab = "overview" | "students" | "staff" | "reports";

function PulseProgressBar({ percent, color }: { percent: number; color: string }) {
  const safePct = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <span className="ops-pulse-bar" aria-hidden>
      <i style={{ width: `${safePct}%`, backgroundColor: color }} />
    </span>
  );
}

function buildQuery(filters: DashboardFilterValues): string {
  const p = new URLSearchParams();
  if (filters.academicYear) p.set("academicYear", filters.academicYear);
  if (filters.standard) p.set("standard", filters.standard);
  if (filters.section) p.set("section", filters.section);
  if (filters.status) p.set("status", filters.status);
  if (filters.category) p.set("category", filters.category);
  if (filters.gender && filters.gender !== "all") p.set("gender", filters.gender);
  const q = p.toString();
  return q ? `?${q}` : "";
}

function buildFilterSummary(filters: DashboardFilterValues, t: (k: string, p?: Record<string, string | number>) => string): string {
  const parts: string[] = [];
  if (filters.academicYear) parts.push(t("dashboard.yearChip", { year: filters.academicYear }));
  if (filters.standard) parts.push(t("dashboard.stdLabel", { standard: filters.standard }));
  if (filters.section) parts.push(t("dashboard.divLabel", { section: filters.section }));
  if (filters.status) parts.push(t(`status.${filters.status}`));
  if (filters.category) parts.push(filters.category);
  if (filters.gender && filters.gender !== "all") {
    const gl = t(`gender.${filters.gender}`);
    parts.push(gl !== `gender.${filters.gender}` ? gl : filters.gender);
  }
  return parts.length ? parts.join(" · ") : t("dashboard.filterAll");
}

export default function SchoolOpsDashboard() {
  const t = useT();
  const [birthdayAutoOpen, setBirthdayAutoOpen] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<DashboardFilterValues>(EMPTY_FILTERS);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [printStudents, setPrintStudents] = useState<ExportStudentRow[]>([]);
  const [printOptions, setPrintOptions] = useState<DashboardExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [filterMeta, setFilterMeta] = useState<DashboardFilterMeta>({
    standards: [],
    sections: [],
    statuses: [],
    categories: [],
    genders: [],
    academicYears: [],
  });
  const [defaultAcademicYear, setDefaultAcademicYear] = useState<string>("");
  const yearBootstrappedRef = useRef(false);
  const [mainTab, setMainTab] = useState<MainTab>("overview");
  const [drillTarget, setDrillTarget] = useState<DrillTarget | null>(null);
  const [drillOpen, setDrillOpen] = useState(false);
  const [quickList, setQuickList] = useState<{
    kind: QuickListKind;
    value: string;
    label: string;
  } | null>(null);
  const [hrMonth, setHrMonth] = useState(() => new Date().getMonth() + 1);
  const [hrYear, setHrYear] = useState(() => new Date().getFullYear());
  const [hrSummary, setHrSummary] = useState<{
    month: number;
    year: number;
    totalStaff: number;
    withSalary: number;
    attendanceMarked: number;
    attendanceUnmarked?: number;
    payrollPending: number;
    payrollPaid: number;
    totalGross: number;
    totalNet: number;
  } | null>(null);
  const [hrModal, setHrModal] = useState<HrModalKind | null>(null);
  const [opsOverview, setOpsOverview] = useState<OpsOverview | null>(null);
  const [govCommand, setGovCommand] = useState<GovCommandData | null>(null);
  const [govCommandError, setGovCommandError] = useState<string | null>(null);
  const [govRetryNonce, setGovRetryNonce] = useState(0);
  const [dashTheme, setDashTheme] = useState<"royal" | "emerald">("royal");
  const [inspectionPreviewOpen, setInspectionPreviewOpen] = useState(false);
  const [inspectionPrincipal, setInspectionPrincipal] = useState("");
  const [inspectionNote, setInspectionNote] = useState("");

  const toggleDashTheme = useCallback(() => {
    setDashTheme((prev) => (prev === "royal" ? "emerald" : "royal"));
  }, []);

  const handlePrintInspection = useCallback(() => {
    if (typeof window === "undefined") return;
    document.body.classList.add("gov-inspection-printing");
    const cleanup = () => {
      document.body.classList.remove("gov-inspection-printing");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        window.print();
        window.setTimeout(cleanup, 1500);
      }, 100);
    });
  }, []);

  const openDrill = useCallback((dimension: DrillDimension, segment: ChartSegment) => {
    const value = segment.id ?? segment.label;
    setDrillTarget({ dimension, value: value || "", label: segment.label });
    setDrillOpen(true);
  }, []);

  const openAllStudents = useCallback(() => {
    setDrillTarget({ dimension: "all", value: "", label: t("dashboard.totalStudents") });
    setDrillOpen(true);
  }, [t]);

  const openQuickList = useCallback((kind: QuickListKind, value: string, label: string) => {
    setQuickList({ kind, value, label });
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setUserRole(d?.user?.role || null))
      .catch(() => setUserRole(null));
  }, []);

  useEffect(() => {
    try {
      setBirthdayAutoOpen(
        new URLSearchParams(window.location.search).get("birthday") === "1",
      );
    } catch {
      setBirthdayAutoOpen(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/staff-hr/summary?month=${hrMonth}&year=${hrYear}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && !d?.error) setHrSummary(d);
      })
      .catch(() => {
        if (!cancelled) setHrSummary(null);
      });
    return () => {
      cancelled = true;
    };
  }, [hrMonth, hrYear]);

  useEffect(() => {
    let cancelled = false;
    const q = filters.academicYear
      ? `?academicYear=${encodeURIComponent(filters.academicYear)}`
      : "";
    fetch(`/api/clerk/dashboard${q}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && !d?.error) setOpsOverview(d);
      })
      .catch(() => {
        if (!cancelled) setOpsOverview(null);
      });
    fetch(`/api/stats/gov-command${q}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (cancelled) return;
        if (r.ok && d && !d?.error) {
          setGovCommand(d);
          setGovCommandError(null);
        } else {
          setGovCommand(null);
          setGovCommandError(d?.error || `HTTP ${r.status}`);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setGovCommand(null);
          setGovCommandError(err instanceof Error ? err.message : "Network error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [filters.academicYear, govRetryNonce]);

  useEffect(() => {
    if (!stats && !hrSummary) return;
    const run = () => {
      prefetchJson(`/api/staff-hr/attendance?month=${hrMonth}&year=${hrYear}&lite=1`);
      prefetchJson(`/api/staff-hr/payroll?month=${hrMonth}&year=${hrYear}&lite=1`);
      prefetchJson("/api/staff?page=1&limit=10&active=true&lite=1");
      prefetchJson("/api/admissions?status=pending&page=1&limit=10&lite=1");
      const studentQ = new URLSearchParams({ page: "1", limit: "10", includeDraft: "1", lite: "1" });
      if (filters.academicYear) studentQ.set("academicYear", filters.academicYear);
      prefetchJson(`/api/students?${studentQ.toString()}`);
    };
    const idle =
      typeof window !== "undefined" && "requestIdleCallback" in window
        ? window.requestIdleCallback
        : (cb: () => void) => window.setTimeout(cb, 350);
    const id = idle(run);
    return () => {
      if (typeof window !== "undefined" && "cancelIdleCallback" in window && typeof id === "number") {
        window.cancelIdleCallback(id);
      } else {
        window.clearTimeout(id as number);
      }
    };
  }, [stats, hrSummary, hrMonth, hrYear, filters.academicYear]);

  const scholarshipHref = (status: string) =>
    userRole === "clerk" ? `/clerk/scholarship?status=${status}` : `/students?status=${status}`;

  const loadStats = useCallback(async (f: DashboardFilterValues) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/stats${buildQuery(f)}`);
      const payload = await res.json();
      if (!res.ok) throw new Error(payload?.error || "Failed to load");
      setStats(payload);
      if (payload.filterMeta) setFilterMeta(payload.filterMeta);
      if (payload.academicYear) setDefaultAcademicYear(payload.academicYear);
      setLastUpdated(new Date());

      // First load: lock dashboard onto school settings year
      if (!yearBootstrappedRef.current) {
        yearBootstrappedRef.current = true;
        if (!f.academicYear && payload.academicYear) {
          setFilters((prev) => ({
            ...prev,
            academicYear: payload.academicYear,
          }));
        }
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load");
      yearBootstrappedRef.current = true;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats(filters);
  }, [filters, loadStats]);

  const categorySegments = useMemo(() => {
    const rows = stats?.categoryChart?.length
      ? stats.categoryChart
      : (stats?.byCategory || []).map((c) => ({
          category: c.category || "Unknown",
          count: c.count,
          color: CATEGORY_CHART_COLORS[c.category || "Unknown"] || CATEGORY_CHART_COLORS.Unknown,
        }));
    return rows
      .filter((c) => c.count > 0)
      .map((c) => ({
        id: c.category,
        label: c.category,
        value: c.count,
        color: c.color,
        percent: stats?.total ? Math.round((c.count / stats.total) * 100) : 0,
      }));
  }, [stats]);

  const standardSegments = useMemo(() => {
    const list = (stats?.byStandard || []).slice().sort((a, b) => Number(a.standard) - Number(b.standard));
    const colors = ["#3b82f6", "#6366f1", "#8b5cf6", "#a855f7", "#0ea5e9", "#14b8a6", "#10b981"];
    return list.map((s, i) => ({
      id: s.standard,
      label: t("dashboard.stdLabel", { standard: s.standard }),
      value: s.count,
      color: colors[i % colors.length],
      percent: stats?.total ? Math.round((s.count / stats.total) * 100) : 0,
    }));
  }, [stats, t]);

  const statusSegments = useMemo(() => {
    return STATUS_KEYS.map((key) => ({
      id: key,
      label: t(`status.${key}`),
      value: stats?.byStatus?.[key] || 0,
      color: STATUS_CHART_COLORS[key],
      percent: stats?.total ? Math.round(((stats?.byStatus?.[key] || 0) / stats.total) * 100) : 0,
    })).filter((s) => s.value > 0);
  }, [stats, t]);

  const genderSegments = useMemo(() => {
    const g = stats?.byGender;
    if (!g) return [];
    return [
      { id: "male", label: t("gender.male"), value: g.male, color: GENDER_CHART_COLORS.male },
      { id: "female", label: t("gender.female"), value: g.female, color: GENDER_CHART_COLORS.female },
      ...(g.other > 0
        ? [{ id: "other", label: t("gender.other"), value: g.other, color: GENDER_CHART_COLORS.other }]
        : []),
    ].filter((s) => s.value > 0);
  }, [stats, t]);

  const admissionSegments = useMemo(() => {
    const a = stats?.admissions;
    if (!a) return [];
    return [
      { id: "pending", label: t("admissionStatus.pending"), value: a.pending, color: "#f59e0b" },
      { id: "verified", label: t("admissionStatus.verified"), value: a.verified, color: "#059669" },
      { id: "rejected", label: t("admissionStatus.rejected"), value: a.rejected, color: "#e11d48" },
    ];
  }, [stats, t]);

  const staffSegments = useMemo(() => {
    const colors = ["#2563eb", "#7c3aed", "#0d9488", "#d97706", "#db2777", "#4f46e5", "#0891b2"];
    return (stats?.staffByDesignation || []).map((row, i) => ({
      id: row.designation,
      label: row.designation,
      value: row.count,
      color: colors[i % colors.length],
    }));
  }, [stats]);

  const classSegments = useMemo(() => {
    const colors = ["#3b82f6", "#6366f1", "#0ea5e9", "#14b8a6", "#8b5cf6", "#f59e0b", "#ec4899"];
    return (stats?.byClass || []).map((c, i) => ({
      id: `${c.standard}|${c.section}`,
      label: c.label,
      value: c.count,
      color: colors[i % colors.length],
      percent: stats?.total ? Math.round((c.count / stats.total) * 100) : 0,
    }));
  }, [stats]);

  const payrollSegments = useMemo(() => {
    if (!hrSummary) return [];
    return [
      { id: "paid", label: t("dashboard.hrPaid"), value: hrSummary.payrollPaid, color: "#059669" },
      { id: "pending", label: t("dashboard.hrPayPending"), value: hrSummary.payrollPending, color: "#d97706" },
    ];
  }, [hrSummary, t]);

  const staffAttnSegments = useMemo(() => {
    if (!hrSummary) return [];
    const marked = hrSummary.attendanceMarked || 0;
    const unmarked =
      hrSummary.attendanceUnmarked ??
      Math.max(0, (hrSummary.totalStaff || 0) - marked);
    return [
      { id: "marked", label: t("dashboard.hrMarked"), value: marked, color: "#0d9488" },
      { id: "unmarked", label: t("dashboard.hrUnmarked"), value: unmarked, color: "#f59e0b" },
    ];
  }, [hrSummary, t]);

  const reportData = useMemo((): DashboardReportData | null => {
    if (!stats) return null;
    return {
      schoolName: stats.schoolName || "School",
      generatedAt: new Date().toLocaleString("en-IN", { dateStyle: "full", timeStyle: "short" }),
      filterSummary: buildFilterSummary(filters, t),
      total: stats.total,
      totalClasses: stats.totalClasses || 0,
      totalStaff: stats.totalStaff || 0,
      completionRate: stats.completionRate,
      byStatus: stats.byStatus,
      byCategory: stats.byCategory,
      byStandard: stats.byStandard || [],
      byClass: stats.byClass || [],
      byGender: stats.byGender || { male: 0, female: 0, other: 0, total: 0 },
    };
  }, [stats, filters, t]);

  const tableByStandard = useMemo(
    () =>
      (stats?.byStandard || []).map((s) => ({
        label: t("dashboard.stdLabel", { standard: s.standard }),
        value: s.count,
        percent: stats?.total ? Math.round((s.count / stats.total) * 100) : 0,
      })),
    [stats, t]
  );

  const tableByClass = useMemo(
    () =>
      (stats?.byClass || []).map((c) => ({
        label: c.label,
        value: c.count,
        percent: stats?.total ? Math.round((c.count / stats.total) * 100) : 0,
      })),
    [stats]
  );

  const tableByCategory = useMemo(
    () =>
      categorySegments.map((c) => ({ label: c.label, value: c.value, percent: c.percent })),
    [categorySegments]
  );

  const tableByStatus = useMemo(
    () => statusSegments.map((s) => ({ label: s.label, value: s.value, percent: s.percent })),
    [statusSegments]
  );

  const tableByGender = useMemo(
    () => genderSegments.map((s) => ({
      label: s.label,
      value: s.value,
      percent: stats?.byGender?.total ? Math.round((s.value / stats.byGender.total) * 100) : 0,
    })),
    [genderSegments, stats]
  );

  const setupFlow = useMemo(
    () => [
      { n: 1, href: "/classes", title: t("dashboard.flow1Title"), desc: t("dashboard.flow1Desc"), who: t("dashboard.flow1Who"), icon: BookOpen, phase: "setup" as const },
      { n: 2, href: "/staff", title: t("dashboard.flow2Title"), desc: t("dashboard.flow2Desc"), who: t("dashboard.flow2Who"), icon: Briefcase, phase: "setup" as const },
      { n: 3, href: "/students", title: t("dashboard.flow3Title"), desc: t("dashboard.flow3Desc"), who: t("dashboard.flow3Who"), icon: Users, phase: "setup" as const },
      { n: 4, href: "/attendance", title: t("dashboard.flow4Title"), desc: t("dashboard.flow4Desc"), who: t("dashboard.flow4Who"), icon: CalendarDays, phase: "daily" as const },
      { n: 5, href: "/results", title: t("dashboard.flow5Title"), desc: t("dashboard.flow5Desc"), who: t("dashboard.flow5Who"), icon: Award, phase: "daily" as const },
      { n: 6, href: "/certificates", title: t("dashboard.flow6Title"), desc: t("dashboard.flow6Desc"), who: t("dashboard.flow6Who"), icon: Star, phase: "docs" as const },
    ],
    [t],
  );

  if (loading && !stats) {
    return <PageLoader label={t("dashboard.loading")} minHeight="60vh" />;
  }

  return (
    <div className={`dashboard-page ops-dash ops-cards-v2 animate-fade-in ${dashTheme === "royal" ? "ops-theme-royal" : ""}`}>
      <DashboardHero
        schoolName={stats?.schoolName}
        logoPath={stats?.logoPath}
        tagline={stats?.tagline}
        academicYear={
          filters.academicYear ||
          stats?.academicYear ||
          opsOverview?.academicYear
        }
        theme={dashTheme}
        onToggleTheme={toggleDashTheme}
        liveSummary={
          govCommand
            ? {
                presentPercent: govCommand.todayAttendance.presentPercent,
                udisePercent: govCommand.udiseCompliance.overallReadinessPct,
                pendingClassesCount: govCommand.todayAttendance.pendingClassesCount,
              }
            : null
        }
      />

      <GovSchoolIdentityRibbon
        data={govCommand}
        onPrintInspection={() => setInspectionPreviewOpen(true)}
      />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5 items-stretch empty:hidden [&>*:only-child]:xl:col-span-2">
        <BirthdayCelebrationCard autoOpen={birthdayAutoOpen} />
        <DeactivationFeed />
      </div>

      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 shadow-sm">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <nav
        className="ops-main-tabs"
        data-active={mainTab}
        aria-label={t("dashboard.mainTabsLabel")}
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          className={mainTab === "overview" ? "is-active" : undefined}
          aria-selected={mainTab === "overview"}
          onClick={() => setMainTab("overview")}
        >
          <span className="ops-main-tab-ico is-overview"><Landmark className="h-4 w-4" /></span>
          <span className="ops-main-tab-copy">
            <span className="ops-main-tab-label">શાળા કમાન્ડ</span>
            <small>UDISE+ · હાજરી · બોર્ડ</small>
          </span>
          <em className="ops-main-tab-count">
            {govCommand ? `${govCommand.udiseCompliance.overallReadinessPct}%` : "…"}
          </em>
        </button>
        <button
          type="button"
          role="tab"
          className={mainTab === "students" ? "is-active" : undefined}
          aria-selected={mainTab === "students"}
          onClick={() => setMainTab("students")}
        >
          <span className="ops-main-tab-ico is-student"><Users className="h-4 w-4" /></span>
          <span className="ops-main-tab-copy">
            <span className="ops-main-tab-label">{t("dashboard.mainTabStudents")}</span>
            <small>{t("dashboard.mainTabStudentsShort")}</small>
          </span>
          <em className="ops-main-tab-count">{(stats?.total || 0).toLocaleString("en-IN")}</em>
        </button>
        <button
          type="button"
          role="tab"
          className={mainTab === "staff" ? "is-active" : undefined}
          aria-selected={mainTab === "staff"}
          onClick={() => setMainTab("staff")}
        >
          <span className="ops-main-tab-ico is-staff"><Briefcase className="h-4 w-4" /></span>
          <span className="ops-main-tab-copy">
            <span className="ops-main-tab-label">{t("dashboard.mainTabStaff")}</span>
            <small>{t("dashboard.mainTabStaffShort")}</small>
          </span>
          <em className="ops-main-tab-count">
            {(hrSummary?.totalStaff ?? stats?.totalStaff ?? 0).toLocaleString("en-IN")}
          </em>
        </button>
        <button
          type="button"
          role="tab"
          className={mainTab === "reports" ? "is-active" : undefined}
          aria-selected={mainTab === "reports"}
          onClick={() => setMainTab("reports")}
        >
          <span className="ops-main-tab-ico is-reports"><BarChart3 className="h-4 w-4" /></span>
          <span className="ops-main-tab-copy">
            <span className="ops-main-tab-label">{t("dashboard.mainTabReports")}</span>
            <small>{t("dashboard.mainTabReportsShort")}</small>
          </span>
          <em className="ops-main-tab-count">{(stats?.totalClasses || 0).toLocaleString("en-IN")}</em>
        </button>
      </nav>

      <div key={mainTab} className="ops-panel-view" data-panel={mainTab}>
      {mainTab === "overview" && (
        <GovCommandOverviewPanel
          data={govCommand}
          error={govCommandError}
          onRetry={() => {
            setGovCommandError(null);
            setGovRetryNonce((n) => n + 1);
          }}
          staffTotal={hrSummary?.totalStaff ?? stats?.totalStaff ?? 0}
          staffMarked={hrSummary?.attendanceMarked ?? 0}
          scholarshipReadyPct={stats?.completionRate ?? 0}
          onPrintInspection={() => setInspectionPreviewOpen(true)}
        />
      )}
      {mainTab === "students" && (
      <>
      <div className="ops-desk ops-desk-compact">
        <DashboardCommandCenter
          parts={["attention"]}
          focus="students"
          compact
          ops={opsOverview}
          hr={hrSummary}
          onOpenAdmissionPending={() =>
            openQuickList("admission", "pending", t("admissionStatus.pending"))
          }
        />

        <section className="ops-pulse ops-pulse-compact ops-metric-strip" aria-label={t("dashboard.pulseTitle")}>
          <div className="ops-pulse-grid">
            <button
              type="button"
              className="ops-pulse-tile is-blue"
              onClick={openAllStudents}
            >
              <span className="ops-pulse-ico"><Users className="h-4 w-4" /></span>
              <span className="ops-pulse-copy">
                <span className="ops-pulse-kicker">{t("dashboard.totalStudents")}</span>
                <strong>{(stats?.total || 0).toLocaleString("en-IN")}</strong>
                <span className="ops-pulse-hint">{t("dashboard.pulseHintStudents")}</span>
              </span>
              <PulseProgressBar
                percent={stats?.completionRate ?? (stats?.total ? 100 : 0)}
                color="#2563EB"
              />
            </button>
            <button
              type="button"
              className="ops-pulse-tile is-emerald"
              onClick={() => openQuickList("admission", "pending", t("admissionStatus.pending"))}
            >
              <span className="ops-pulse-ico"><ClipboardCheck className="h-4 w-4" /></span>
              <span className="ops-pulse-copy">
                <span className="ops-pulse-kicker">વેરિફિકેશન બાકી</span>
                <strong>{(stats?.admissions?.pending ?? opsOverview?.admissions?.pending ?? 0).toLocaleString("en-IN")}</strong>
                <span className="ops-pulse-hint">Pending Admissions</span>
              </span>
              <PulseProgressBar
                percent={
                  stats?.total
                    ? Math.round(
                        (((stats?.admissions?.verified ?? opsOverview?.admissions?.verified ?? 0) /
                          Math.max(1, stats.total)) *
                          100),
                      )
                    : 0
                }
                color="#047857"
              />
            </button>
            <Link href="/classes" className="ops-pulse-tile is-amber">
              <span className="ops-pulse-ico"><BookOpen className="h-4 w-4" /></span>
              <span className="ops-pulse-copy">
                <span className="ops-pulse-kicker">{t("dashboard.totalClasses")}</span>
                <strong>{(stats?.totalClasses || opsOverview?.classes?.total || 0).toLocaleString("en-IN")}</strong>
                <span className="ops-pulse-hint">{t("dashboard.pulseHintClasses")}</span>
              </span>
              <PulseProgressBar
                percent={
                  govCommand?.todayAttendance.totalClasses
                    ? Math.round(
                        (govCommand.todayAttendance.markedClassesCount /
                          govCommand.todayAttendance.totalClasses) *
                          100,
                      )
                    : (stats?.totalClasses ? 100 : 0)
                }
                color="#D97706"
              />
            </Link>
            <Link href="/subjects" className="ops-pulse-tile is-violet">
              <span className="ops-pulse-ico"><Award className="h-4 w-4" /></span>
              <span className="ops-pulse-copy">
                <span className="ops-pulse-kicker">{t("dashboard.totalSubjects")}</span>
                <strong>{(opsOverview?.subjects?.total || 0).toLocaleString("en-IN")}</strong>
                <span className="ops-pulse-hint">{t("dashboard.pulseHintSubjects")}</span>
              </span>
              <PulseProgressBar
                percent={opsOverview?.subjects?.total ? 100 : 0}
                color="#7C3AED"
              />
            </Link>
            <Link href="/attendance" className="ops-pulse-tile is-slate">
              <span className="ops-pulse-ico"><CalendarDays className="h-4 w-4" /></span>
              <span className="ops-pulse-copy">
                <span className="ops-pulse-kicker">{t("dashboard.attendanceMonth")}</span>
                <strong>
                  {(opsOverview?.attendance?.monthsMarkedThisMonth || 0).toLocaleString("en-IN")}
                </strong>
                <span className="ops-pulse-hint">{t("dashboard.pulseHintAttendance")}</span>
              </span>
              <PulseProgressBar
                percent={
                  stats?.totalClasses
                    ? Math.min(
                        100,
                        Math.round(
                          ((opsOverview?.attendance?.monthsMarkedThisMonth || 0) /
                            stats.totalClasses) *
                            100,
                        ),
                      )
                    : 0
                }
                color="#0891B2"
              />
            </Link>
          </div>
        </section>
      </div>

      <GovStudentHub
        total={stats?.total || 0}
        byStatus={stats?.byStatus || {}}
        byCategory={stats?.byCategory || []}
        byClass={stats?.byClass || []}
        byGender={stats?.byGender || { male: 0, female: 0, other: 0, total: 0 }}
        withoutPhoto={opsOverview?.students?.withoutPhoto ?? opsOverview?.idCards?.needingPhoto ?? 0}
        scholarshipHref={scholarshipHref}
        onOpenClass={(standard, section, label) =>
          openDrill("class", { id: `${standard}|${section}`, label, value: 0, color: "" })
        }
        onOpenCategory={(category) =>
          openDrill("category", { id: category, label: category, value: 0, color: "" })
        }
      />

      <section className="ops-insights ops-insights-compact ops-student-manage">
        <div className="ops-flow-more ops-staff-shortcuts">
          <span className="ops-flow-more-label">{t("dashboard.studentShortcuts")}</span>
          <div className="ops-flow-actions">
            {(
              [
                { href: "/import", label: t("dashboard.shortcutImport"), icon: Upload, tone: "teal" as const },
                { href: "/id-cards", label: t("dashboard.shortcutIdCards"), icon: CreditCard, tone: "violet" as const },
                { href: "/attendance", label: t("dashboard.shortcutStudentAttn"), icon: CalendarDays, tone: "amber" as const },
                { href: "/admissions", label: t("dashboard.shortcutVerifyDesk"), icon: ClipboardCheck, tone: "sky" as const },
                { href: scholarshipHref("ready"), label: t("dashboard.readyToSubmit"), icon: Send, tone: "indigo" as const },
              ]
            ).map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.href + item.label} href={item.href} className="ops-flow-action" data-tone={item.tone}>
                  <span className="ops-flow-action-ico"><Icon className="h-4 w-4" /></span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <DashboardCommandCenter
        parts={["hubs"]}
        focus="students"
        compact
        ops={opsOverview}
        hr={hrSummary}
      />

      {!(stats?.total && stats.total > 0 && (stats.totalClasses || 0) > 0) ? (
      <section className="ops-flow ops-flow-compact ops-flow-slim">
        <div className="ops-flow-steps">
          {setupFlow.map((step, i) => {
            const Icon = step.icon;
            return (
              <div key={step.n} className="ops-flow-cell" data-phase={step.phase}>
                {i > 0 ? <span className="ops-flow-line" aria-hidden /> : null}
                <Link href={step.href} className="ops-flow-step">
                  <span className="ops-flow-num">{step.n}</span>
                  <span className="ops-flow-ico"><Icon className="h-4 w-4" /></span>
                  <span className="ops-flow-txt">
                    <strong>{step.title}</strong>
                  </span>
                </Link>
              </div>
            );
          })}
        </div>
      </section>
      ) : null}
      </>
      )}

      {mainTab === "staff" && (
      <>
      <div className="ops-desk ops-desk-staff ops-desk-compact">
        <DashboardCommandCenter
          parts={["attention"]}
          focus="staff"
          compact
          ops={opsOverview}
          hr={hrSummary}
          onOpenStaffAttendance={() => setHrModal("attendanceUnmarked")}
          onOpenPayrollPending={() => setHrModal("payrollPending")}
        />

        <section className="ops-pulse ops-pulse-compact ops-pulse-staff ops-metric-strip" aria-label={t("dashboard.mainTabStaff")}>
          <div className="ops-pulse-grid ops-pulse-grid-staff">
            <button
              type="button"
              className="ops-pulse-tile is-emerald"
              onClick={() => openQuickList("staff", "", t("dashboard.staffActive"))}
            >
              <span className="ops-pulse-ico"><Briefcase className="h-4 w-4" /></span>
              <span className="ops-pulse-copy">
                <span className="ops-pulse-kicker">{t("dashboard.staffActive")}</span>
                <strong>{(hrSummary?.totalStaff ?? stats?.totalStaff ?? 0).toLocaleString("en-IN")}</strong>
                <span className="ops-pulse-hint">{t("dashboard.pulseHintStaff")}</span>
              </span>
              <PulseProgressBar
                percent={(hrSummary?.totalStaff ?? stats?.totalStaff ?? 0) > 0 ? 100 : 0}
                color="#047857"
              />
            </button>
            <button type="button" className="ops-pulse-tile is-slate" onClick={() => setHrModal("attendance")}>
              <span className="ops-pulse-ico"><ClipboardCheck className="h-4 w-4" /></span>
              <span className="ops-pulse-copy">
                <span className="ops-pulse-kicker">{t("dashboard.hrAttendanceMarked")}</span>
                <strong>
                  {(hrSummary?.attendanceMarked || 0).toLocaleString("en-IN")}
                  <small className="ops-pulse-of">/{(hrSummary?.totalStaff || stats?.totalStaff || 0).toLocaleString("en-IN")}</small>
                </strong>
                <span className="ops-pulse-hint">{t("dashboard.pulseHintAttnMarked")}</span>
              </span>
              <PulseProgressBar
                percent={
                  (hrSummary?.totalStaff || stats?.totalStaff || 0) > 0
                    ? Math.round(
                        ((hrSummary?.attendanceMarked || 0) /
                          (hrSummary?.totalStaff || stats?.totalStaff || 1)) *
                          100,
                      )
                    : 0
                }
                color="#0891B2"
              />
            </button>
            <button type="button" className="ops-pulse-tile is-amber" onClick={() => setHrModal("attendanceUnmarked")}>
              <span className="ops-pulse-ico"><Clock className="h-4 w-4" /></span>
              <span className="ops-pulse-copy">
                <span className="ops-pulse-kicker">{t("dashboard.hrAttendanceUnmarked")}</span>
                <strong>
                  {(
                    hrSummary?.attendanceUnmarked ??
                    Math.max(
                      0,
                      (hrSummary?.totalStaff || stats?.totalStaff || 0) - (hrSummary?.attendanceMarked || 0),
                    )
                  ).toLocaleString("en-IN")}
                </strong>
                <span className="ops-pulse-hint">{t("dashboard.pulseHintAttnUnmarked")}</span>
              </span>
              <PulseProgressBar
                percent={
                  (hrSummary?.totalStaff || stats?.totalStaff || 0) > 0
                    ? Math.round(
                        ((hrSummary?.attendanceUnmarked ??
                          Math.max(
                            0,
                            (hrSummary?.totalStaff || stats?.totalStaff || 0) -
                              (hrSummary?.attendanceMarked || 0),
                          )) /
                          (hrSummary?.totalStaff || stats?.totalStaff || 1)) *
                          100,
                      )
                    : 0
                }
                color="#D97706"
              />
            </button>
            <button type="button" className="ops-pulse-tile is-blue" onClick={() => setHrModal("payrollPaid")}>
              <span className="ops-pulse-ico"><Wallet className="h-4 w-4" /></span>
              <span className="ops-pulse-copy">
                <span className="ops-pulse-kicker">{t("dashboard.hrPaid")}</span>
                <strong>{(hrSummary?.payrollPaid || 0).toLocaleString("en-IN")}</strong>
                <span className="ops-pulse-hint">{t("dashboard.pulseHintPaid")}</span>
              </span>
              <PulseProgressBar
                percent={
                  (hrSummary?.payrollPaid || 0) + (hrSummary?.payrollPending || 0) > 0
                    ? Math.round(
                        ((hrSummary?.payrollPaid || 0) /
                          ((hrSummary?.payrollPaid || 0) + (hrSummary?.payrollPending || 0))) *
                          100,
                      )
                    : 0
                }
                color="#2563EB"
              />
            </button>
            <button type="button" className="ops-pulse-tile is-rose" onClick={() => setHrModal("payrollPending")}>
              <span className="ops-pulse-ico"><AlertCircle className="h-4 w-4" /></span>
              <span className="ops-pulse-copy">
                <span className="ops-pulse-kicker">{t("dashboard.hrPayPending")}</span>
                <strong>{(hrSummary?.payrollPending || 0).toLocaleString("en-IN")}</strong>
                <span className="ops-pulse-hint">{t("dashboard.pulseHintPayPending")}</span>
              </span>
              <PulseProgressBar
                percent={
                  (hrSummary?.payrollPaid || 0) + (hrSummary?.payrollPending || 0) > 0
                    ? Math.round(
                        ((hrSummary?.payrollPending || 0) /
                          ((hrSummary?.payrollPaid || 0) + (hrSummary?.payrollPending || 0))) *
                          100,
                      )
                    : 0
                }
                color="#E11D48"
              />
            </button>
          </div>
        </section>
      </div>

      <GovStaffHub
        hrSummary={hrSummary}
        staffByDesignation={stats?.staffByDesignation || []}
        appTeachersActive={govCommand?.schoolIdentity.mobileAppTeachersActive ?? 0}
        appTeachersTotal={govCommand?.schoolIdentity.totalActiveTeachers ?? (hrSummary?.totalStaff ?? stats?.totalStaff ?? 0)}
        onOpenDesignation={(designation) => openQuickList("staff", designation, designation)}
        onOpenPayrollModal={(kind) => setHrModal(kind)}
      />

      <section className="ops-insights ops-insights-staff ops-insights-compact">
        <div className="ops-insights-body">
          <div className="ops-staff-panel">
            <div className="ops-flow-more ops-staff-shortcuts">
              <span className="ops-flow-more-label">{t("dashboard.staffShortcuts")}</span>
              <div className="ops-flow-actions">
                {(
                  [
                    { href: "/staff/attendance", label: t("dashboard.shortcutAttendance"), icon: CalendarDays, tone: "teal" as const },
                    { href: "/staff/payroll", label: t("dashboard.shortcutPayroll"), icon: Wallet, tone: "amber" as const },
                    { href: "/staff/salary-slip", label: t("dashboard.shortcutSalarySlip"), icon: FileSpreadsheet, tone: "violet" as const },
                    { href: "/staff/salary-statement", label: t("dashboard.shortcutStatement"), icon: FileSpreadsheet, tone: "indigo" as const },
                    { href: "/staff/income-tax", label: t("dashboard.hubLinkTax"), icon: Receipt, tone: "sky" as const },
                    { href: "/staff", label: t("dashboard.shortcutAllStaff"), icon: Briefcase, tone: "teal" as const },
                  ]
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link key={item.href} href={item.href} className="ops-flow-action" data-tone={item.tone}>
                      <span className="ops-flow-action-ico"><Icon className="h-4 w-4" /></span>
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>

            <div className="ops-admit-grid ops-staff-charts">
              <article className="ops-chart-card" data-tone="violet">
                <header>
                  <h3>{t("dashboard.staffByDesignation")}</h3>
                </header>
                {staffSegments.length > 0 ? (
                  <VerticalBarChart
                    segments={staffSegments}
                    onSegmentClick={(seg) =>
                      openQuickList("staff", seg.id || seg.label, seg.label)
                    }
                  />
                ) : (
                  <div className="ops-insights-empty-box">
                    <p>{t("dashboard.noClassData")}</p>
                  </div>
                )}
              </article>

              <article className="ops-chart-card" data-tone="teal">
                <header>
                  <h3>{t("dashboard.hrModalAttendance")}</h3>
                </header>
                {staffAttnSegments.length > 0 ? (
                  <DoughnutChart
                    segments={staffAttnSegments}
                    centerValue={hrSummary?.totalStaff || 0}
                    centerLabel={t("dashboard.totalLabel")}
                    size={140}
                    onSegmentClick={(seg) =>
                      setHrModal(seg.id === "unmarked" ? "attendanceUnmarked" : "attendance")
                    }
                  />
                ) : (
                  <div className="ops-insights-empty-box">
                    <p>{t("dashboard.noClassData")}</p>
                  </div>
                )}
              </article>

              <article className="ops-chart-card" data-tone="blue">
                <header>
                  <h3>{t("dashboard.hrPayrollChart")}</h3>
                </header>
                {payrollSegments.length > 0 ? (
                  <DoughnutChart
                    segments={payrollSegments}
                    centerValue={(hrSummary?.payrollPaid || 0) + (hrSummary?.payrollPending || 0)}
                    centerLabel={t("dashboard.totalLabel")}
                    size={140}
                    onSegmentClick={(seg) =>
                      setHrModal(seg.id === "paid" ? "payrollPaid" : "payrollPending")
                    }
                  />
                ) : (
                  <div className="ops-insights-empty-box">
                    <p>{t("dashboard.hrPayrollEmpty")}</p>
                    <Link href="/staff/payroll" className="text-sm font-bold text-blue-700 hover:underline">
                      {t("dashboard.shortcutPayroll")}
                    </Link>
                  </div>
                )}
              </article>
            </div>
          </div>
        </div>
      </section>

      <DashboardCommandCenter
        parts={["hubs"]}
        focus="staff"
        compact
        ops={opsOverview}
        hr={hrSummary}
      />
      </>
      )}

      {mainTab === "reports" && (
        <>
          <GovReportsHub
            govCommand={govCommand}
            completionRate={stats?.completionRate ?? 0}
            onPrintInspection={() => setInspectionPreviewOpen(true)}
          />
          <DashboardReportsPanel
          filters={filters}
          filterMeta={filterMeta}
          defaultAcademicYear={defaultAcademicYear}
          onFiltersChange={setFilters}
          stats={stats}
          ops={opsOverview}
          report={reportData}
          loading={loading}
          lastUpdated={lastUpdated}
          onRefresh={() => loadStats(filters)}
          onPrintReady={(rows, options) => {
            setPrintStudents(rows);
            setPrintOptions(options);
          }}
          categorySegments={categorySegments}
          standardSegments={standardSegments}
          statusSegments={statusSegments}
          genderSegments={genderSegments}
          classSegments={classSegments}
          admissionSegments={admissionSegments}
          staffSegments={staffSegments}
          staffAttnSegments={staffAttnSegments}
          payrollSegments={payrollSegments}
          tableByStandard={tableByStandard}
          tableByClass={tableByClass}
          tableByCategory={tableByCategory}
          tableByStatus={tableByStatus}
          tableByGender={tableByGender}
          onDrill={openDrill}
          hr={hrSummary}
          onHrPeriodChange={(month, year) => {
            setHrMonth(month);
            setHrYear(year);
          }}
          onOpenAllStudents={openAllStudents}
          onOpenAdmission={(status, label) => openQuickList("admission", status, label)}
          onOpenStaffList={(value, label) => openQuickList("staff", value, label)}
          onOpenHr={setHrModal}
        />
        </>
      )}
      </div>

      {loading && stats && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full border border-blue-200 bg-white px-4 py-2 text-xs font-medium text-blue-700 shadow-lg print:hidden">
          <Spinner size="sm" />
          {t("dashboard.loading")}
        </div>
      )}

      <DashboardPrintReport report={reportData} students={printStudents} options={printOptions} />
      <GovInspectionPrintReport
        data={govCommand}
        staffTotal={hrSummary?.totalStaff ?? stats?.totalStaff ?? 0}
        staffPresent={hrSummary?.attendanceMarked ?? 0}
        principalName={inspectionPrincipal || undefined}
        inspectionNote={inspectionNote}
      />
      <GovInspectionPreviewModal
        open={inspectionPreviewOpen}
        onClose={() => setInspectionPreviewOpen(false)}
        onPrint={() => {
          setInspectionPreviewOpen(false);
          handlePrintInspection();
        }}
        data={govCommand}
        staffTotal={hrSummary?.totalStaff ?? stats?.totalStaff ?? 0}
        staffPresent={hrSummary?.attendanceMarked ?? 0}
        principalName={inspectionPrincipal}
        onPrincipalNameChange={setInspectionPrincipal}
        inspectionNote={inspectionNote}
        onInspectionNoteChange={setInspectionNote}
      />

      <DashboardDrillModal
        key={drillTarget ? `${drillTarget.dimension}:${drillTarget.value}` : "drill"}
        open={drillOpen}
        onClose={() => setDrillOpen(false)}
        target={drillTarget}
        baseFilters={filters}
        filterMeta={filterMeta}
        report={reportData}
        onPrintReady={(rows, options) => {
          setPrintStudents(rows);
          setPrintOptions(options);
        }}
      />

      <DashboardQuickListModal
        key={quickList ? `${quickList.kind}:${quickList.value}` : "quick"}
        open={Boolean(quickList)}
        onClose={() => setQuickList(null)}
        kind={quickList?.kind || "admission"}
        value={quickList?.value || ""}
        label={quickList?.label || ""}
      />

      <DashboardHrDataModal
        key={hrModal || "hr"}
        open={Boolean(hrModal)}
        onClose={() => setHrModal(null)}
        kind={hrModal || "attendance"}
        month={hrSummary?.month || new Date().getMonth() + 1}
        year={hrSummary?.year || new Date().getFullYear()}
      />
    </div>
  );
}
