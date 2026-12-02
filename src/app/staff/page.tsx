"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import type { Staff } from "@/generated/prisma/client";
import {
  Award,
  BookMarked,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Download,
  Edit,
  FileSpreadsheet,
  GraduationCap,
  IndianRupee,
  KeyRound,
  LayoutGrid,
  List,
  Mail,
  Phone,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { ClickableStaffPhoto } from "@/components/staff/staff-photo-lightbox";
import { StaffQuickPreviewModal } from "@/components/staff/staff-quick-modal";
import { StudentsPaginationBar } from "@/components/students/students-pagination";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { GlobalDataTable } from "@/components/ui/global-data-table";
import { PageLoader, Spinner } from "@/components/ui/loader";
import { Select } from "@/components/ui/select";
import { useT } from "@/i18n/locale-provider";
import { STAFF_DESIGNATIONS, getStaffRoleWork } from "@/lib/constants";
import { staffPhotoPublicUrl } from "@/lib/staff-photo";
import { cn } from "@/lib/utils";
import "./staff-hub.css";

type StaffRow = Staff & { _count?: { classes: number; supervisorClasses?: number } };
type ViewMode = "table" | "cards";
type ActiveFilter = "active" | "all";

type HrSummary = {
  month: number;
  year: number;
  totalStaff: number;
  withSalary: number;
  attendanceMarked: number;
  attendanceUnmarked?: number;
  payrollPending: number;
  payrollPaid: number;
  totalGross?: number;
  totalNet: number;
};

function staffPrimaryName(s: StaffRow): string {
  const gu = [s.firstNameGu, s.lastNameGu].filter(Boolean).join(" ").trim();
  const en = [s.firstName, s.lastName].filter(Boolean).join(" ").trim();
  return gu || en || "Staff Member";
}

function staffSecondaryName(s: StaffRow): string {
  const gu = [s.firstNameGu, s.lastNameGu].filter(Boolean).join(" ").trim();
  const en = [s.firstName, s.lastName].filter(Boolean).join(" ").trim();
  return gu && en && gu !== en ? en : "";
}

function staffInitial(s: StaffRow): string {
  return (s.firstName || s.lastName || s.firstNameGu || "S").charAt(0).toUpperCase();
}

function designationTone(desig?: string | null): string {
  const d = String(desig || "").toLowerCase();
  if (d.includes("principal") || d.includes("head"))
    return "border-amber-200 bg-amber-50 text-amber-900";
  if (d.includes("supervisor"))
    return "border-violet-200 bg-violet-50 text-violet-900";
  if (d.includes("clerk"))
    return "border-sky-200 bg-sky-50 text-sky-900";
  if (d.includes("peon") || d.includes("puen"))
    return "border-slate-200 bg-slate-100 text-slate-700";
  return "border-teal-200 bg-teal-50 text-teal-900";
}

function designationRibbon(desig?: string | null): string {
  const d = String(desig || "").toLowerCase();
  if (d.includes("principal") || d.includes("head"))
    return "from-amber-500 via-orange-500 to-amber-400";
  if (d.includes("supervisor"))
    return "from-violet-600 via-purple-500 to-indigo-500";
  if (d.includes("clerk"))
    return "from-sky-600 via-cyan-500 to-blue-500";
  if (d.includes("peon") || d.includes("puen"))
    return "from-slate-500 via-slate-400 to-slate-500";
  return "from-[#0f294a] via-[#0d6e6e] to-teal-500";
}

const HR_TOOLS = [
  {
    href: "/staff/attendance",
    icon: ClipboardList,
    label: "હાજરી (Attendance)",
    shortLabel: "હાજરી",
    tileBg: "bg-violet-500/25 border-violet-300/30 text-violet-200",
  },
  {
    href: "/staff/payroll",
    icon: Wallet,
    label: "પેરોલ / પગાર",
    shortLabel: "પેરોલ",
    tileBg: "bg-emerald-500/25 border-emerald-300/30 text-emerald-200",
  },
  {
    href: "/staff/register",
    icon: BookMarked,
    label: "સર્વિસ રજિસ્ટર",
    shortLabel: "રજિસ્ટર",
    tileBg: "bg-sky-500/25 border-sky-300/30 text-sky-200",
  },
  {
    href: "/staff/salary-slip",
    icon: Receipt,
    label: "પગાર સ્લિપ",
    shortLabel: "સ્લિપ",
    tileBg: "bg-amber-500/25 border-amber-300/30 text-amber-200",
  },
  {
    href: "/staff/salary-statement",
    icon: FileSpreadsheet,
    label: "માસિક પત્રક",
    shortLabel: "પત્રક",
    tileBg: "bg-teal-500/25 border-teal-300/30 text-teal-200",
  },
  {
    href: "/staff/salary-ledger",
    icon: ClipboardList,
    label: "પગાર ખાતાવહી",
    shortLabel: "ખાતાવહી",
    tileBg: "bg-indigo-500/25 border-indigo-300/30 text-indigo-200",
  },
  {
    href: "/staff/salary-certificate",
    icon: Award,
    label: "પગાર પ્રમાણપત્ર",
    shortLabel: "પ્રમાણપત્ર",
    tileBg: "bg-rose-500/25 border-rose-300/30 text-rose-200",
  },
  {
    href: "/staff/income-tax",
    icon: IndianRupee,
    label: "ઇન્કમ ટેક્સ",
    shortLabel: "ટેક્સ",
    tileBg: "bg-orange-500/25 border-orange-300/30 text-orange-200",
  },
  {
    href: "/staff/holidays",
    icon: CalendarDays,
    label: "રજા કેલેન્ડર",
    shortLabel: "રજાઓ",
    tileBg: "bg-cyan-500/25 border-cyan-300/30 text-cyan-200",
  },
] as const;

export default function StaffPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <StaffContent />
    </Suspense>
  );
}

function StaffContent() {
  const t = useT();
  const searchParams = useSearchParams();

  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [loading, setLoading] = useState(true);

  const [searchInput, setSearchInput] = useState(
    () => searchParams.get("search") || "",
  );
  const [search, setSearch] = useState(
    () => (searchParams.get("search") || "").trim(),
  );
  const [designation, setDesignation] = useState(
    () => searchParams.get("designation") || "",
  );
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>("active");
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  const searchBoxRef = useRef<HTMLInputElement>(null);
  const requestSeq = useRef(0);
  const [dashHref, setDashHref] = useState("/dashboard");
  const [isAdmin, setIsAdmin] = useState(false);
  const [hrSummary, setHrSummary] = useState<HrSummary | null>(null);
  const [quickPreviewStaff, setQuickPreviewStaff] = useState<StaffRow | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (d?.user?.role === "clerk") setDashHref("/clerk");
        setIsAdmin(d?.user?.role === "school_admin");
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch("/api/staff-hr/summary", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.totalStaff === "number") setHrSummary(d);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchStaff = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
        active: activeFilter === "active" ? "true" : "false",
      });
      if (search) params.set("search", search);
      if (designation) params.set("designation", designation);
      const res = await fetch(`/api/staff?${params}`, { cache: "no-store" });
      const data = await res.json();
      if (seq !== requestSeq.current) return;
      setStaff(data.staff || []);
      setTotal(data.total ?? 0);
    } catch {
      if (seq === requestSeq.current) {
        setStaff([]);
        setTotal(0);
      }
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [search, designation, activeFilter, page, pageSize]);

  useEffect(() => {
    const tmr = window.setTimeout(() => {
      void fetchStaff();
    }, 0);
    return () => window.clearTimeout(tmr);
  }, [fetchStaff]);

  const exportCsv = () => {
    if (!staff.length) return;
    const csv = [
      ["Code", "Name (GU)", "Name (EN)", "Designation", "Mobile", "Email", "Salary", "Classes", "Status"],
      ...staff.map((s) => [
        s.employeeId || "",
        [s.firstNameGu, s.lastNameGu].filter(Boolean).join(" ").trim(),
        [s.firstName, s.lastName].filter(Boolean).join(" ").trim(),
        s.designation || "",
        s.mobileNumber || "",
        s.email || "",
        s.monthlySalary ? String(s.monthlySalary) : "",
        String((s._count?.classes ?? 0) + (s._count?.supervisorClasses ?? 0)),
        s.isActive ? "Active" : "Inactive",
      ]),
    ]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }),
    );
    link.download = `staff-directory-page-${page}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const columns = useMemo<ColumnDef<StaffRow>[]>(
    () => [
      {
        header: t("common.name"),
        accessorFn: (s) => staffPrimaryName(s),
        cell: ({ row }) => {
          const s = row.original;
          const primary = staffPrimaryName(s);
          const secondary = staffSecondaryName(s);
          const initial = staffInitial(s);
          const photoSrc = staffPhotoPublicUrl(s.photoPath);
          return (
            <div className="flex items-center gap-3 min-w-[13rem]">
              <ClickableStaffPhoto
                src={photoSrc}
                name={primary}
                subtitle={[s.designation, s.employeeId].filter(Boolean).join(" · ")}
                initial={initial}
              />
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => setQuickPreviewStaff(s)}
                  className="text-left font-bold text-slate-900 hover:text-teal-700 transition"
                >
                  {primary}
                </button>
                {secondary && (
                  <p className="text-[11px] text-slate-500 truncate">{secondary}</p>
                )}
              </div>
            </div>
          );
        },
      },
      {
        header: t("staffPage.teacherCode"),
        accessorKey: "employeeId",
        cell: ({ row }) => (
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
            {row.original.employeeId || "—"}
          </span>
        ),
      },
      {
        header: t("staffPage.designation"),
        accessorKey: "designation",
        cell: ({ row }) => (
          <span
            className={cn(
              "inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
              designationTone(row.original.designation),
            )}
          >
            {row.original.designation || "—"}
          </span>
        ),
      },
      {
        header: "મુખ્ય કામગીરી",
        accessorFn: (s) => {
          const roleWork = getStaffRoleWork(s.designation);
          return roleWork.length > 0 ? roleWork[0] : "General school operations";
        },
        cell: ({ getValue }) => (
          <span className="text-xs text-slate-600 line-clamp-2 max-w-[14rem]">
            {String(getValue())}
          </span>
        ),
      },
      {
        header: t("fields.mobile"),
        accessorKey: "mobileNumber",
        cell: ({ row }) =>
          row.original.mobileNumber ? (
            <a
              href={`tel:${row.original.mobileNumber}`}
              className="font-mono text-xs font-semibold text-sky-800 hover:underline"
            >
              {row.original.mobileNumber}
            </a>
          ) : (
            "—"
          ),
      },
      {
        header: t("staffPage.classesColumn"),
        accessorFn: (s) =>
          (s._count?.classes ?? 0) + (s._count?.supervisorClasses ?? 0),
        cell: ({ getValue }) => {
          const n = Number(getValue() || 0);
          return (
            <span
              className={cn(
                "inline-flex min-w-[2rem] justify-center rounded-md px-2 py-0.5 text-xs font-extrabold tabular-nums",
                n > 0
                  ? "bg-indigo-50 text-indigo-800 border border-indigo-200"
                  : "bg-slate-100 text-slate-500",
              )}
            >
              {n}
            </span>
          );
        },
      },
      {
        header: t("common.status"),
        accessorFn: (s) => (s.isActive ? t("common.active") : t("common.inactive")),
        cell: ({ row }) => (
          <span
            className={cn(
              "inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
              row.original.isActive
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-slate-200 bg-slate-100 text-slate-600",
            )}
          >
            {row.original.isActive ? t("common.active") : t("common.inactive")}
          </span>
        ),
      },
      {
        header: () => <span className="block text-right">{t("common.actions")}</span>,
        id: "actions",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 px-2 text-xs border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100"
              onClick={() => setQuickPreviewStaff(row.original)}
            >
              <Sparkles className="h-3 w-3 text-sky-600" />
              ઝલક
            </Button>
            {isAdmin && (
              <Link
                href={`/staff/${row.original.id}/account`}
                title={t("accountSettings.loginPasswordAction")}
              >
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 px-2 text-teal-700 border-teal-200 hover:bg-teal-50"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                </Button>
              </Link>
            )}
            <Link href={`/staff/${row.original.id}/edit`} title={t("common.edit")}>
              <Button variant="secondary" size="sm" className="h-8 px-2">
                <Edit className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        ),
      },
    ],
    [isAdmin, t],
  );

  const attendancePct =
    hrSummary && hrSummary.totalStaff > 0
      ? Math.round((hrSummary.attendanceMarked / hrSummary.totalStaff) * 100)
      : 0;
  const salaryPct =
    hrSummary && hrSummary.totalStaff > 0
      ? Math.round((hrSummary.withSalary / hrSummary.totalStaff) * 100)
      : 0;
  const activeFilterCount =
    (designation ? 1 : 0) + (activeFilter === "all" ? 1 : 0) + (search ? 1 : 0);

  return (
    <PageShell
      title={t("staffPage.title")}
      subtitle={t("staffPage.staffCount", { count: total })}
      icon={<Users className="h-5 w-5" />}
      breadcrumbs={[
        { label: t("nav.dashboard"), href: dashHref },
        { label: t("nav.staff") },
      ]}
      actions={
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <Link href="/staff/register" className="w-full sm:w-auto">
            <Button variant="outline" size="sm" className="w-full sm:w-auto">
              <ClipboardList className="h-3.5 w-3.5" />
              {t("staffRegister.title")}
            </Button>
          </Link>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!staff.length}
            onClick={exportCsv}
            className="w-full sm:w-auto"
          >
            <Download className="h-3.5 w-3.5" />
            CSV એક્સપોર્ટ
          </Button>
          <Link href="/staff/new" className="hidden sm:inline-flex sm:w-auto">
            <Button size="sm" className="w-full sm:w-auto">
              <Plus className="h-4 w-4" />
              {t("staffPage.addStaff")}
            </Button>
          </Link>
        </div>
      }
    >
      <div className="space-y-4 pb-24 sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {/* Royal Navy Staff & HR Command Hero — Distinct Mobile App Layout vs Desktop Grid */}
        <section
          className="relative overflow-hidden rounded-2xl border border-[#0f294a]/20 p-3.5 sm:p-5 text-slate-50 shadow-lg"
          style={{
            background:
              "radial-gradient(ellipse 65% 90% at 100% 0%, rgb(20 184 166 / 0.24), transparent 55%), radial-gradient(ellipse 55% 75% at 0% 100%, rgb(245 158 11 / 0.14), transparent 55%), linear-gradient(135deg, #08172b 0%, #0f294a 58%, #0d4a5a 100%)",
          }}
        >
          {/* Mobile Phone Layout (< sm): Compact Header + Swipeable KPI Rail + App Icon Dock */}
          <div className="sm:hidden space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1 min-w-0">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  સ્ટાફ & HR મોબાઈલ હબ
                </span>
                <h2 className="text-base font-black tracking-tight text-white leading-snug">
                  કુલ {hrSummary?.totalStaff ?? total} સક્રિય સ્ટાફ
                </h2>
              </div>
              <Link
                href="/staff/new"
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 px-3 py-1.5 text-xs font-black text-slate-950 shadow-md active:scale-95 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                ઉમેરો
              </Link>
            </div>

            {/* Mobile Swipeable KPI Snap Carousel */}
            <div className="-mx-3.5 px-3.5 flex gap-2.5 overflow-x-auto staff-snap-rail pb-0.5 tabular-nums">
              <div className="staff-snap-item shrink-0 w-[64%] rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-sky-200">
                  માસિક હાજરી નોંધાયેલ
                </span>
                <strong className="mt-0.5 block text-lg font-black text-white">
                  {hrSummary ? `${hrSummary.attendanceMarked} / ${hrSummary.totalStaff}` : "—"}
                </strong>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-400 to-sky-400"
                    style={{ width: `${attendancePct}%` }}
                  />
                </div>
              </div>

              <div className="staff-snap-item shrink-0 w-[68%] rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-emerald-200">
                  માસિક નેટ પગાર
                </span>
                <strong className="mt-0.5 block text-lg font-black text-emerald-300">
                  ₹{(hrSummary?.totalNet ?? 0).toLocaleString("en-IN")}
                </strong>
                <span className="mt-0.5 block text-[10px] text-amber-200">
                  {hrSummary?.payrollPending ?? 0} બાકી · {hrSummary?.payrollPaid ?? 0} ચૂકવેલ
                </span>
              </div>

              <div className="staff-snap-item shrink-0 w-[60%] rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-teal-200">
                  પગાર સ્ટ્રક્ચર સેટ
                </span>
                <strong className="mt-0.5 block text-lg font-black text-white">
                  {hrSummary ? `${hrSummary.withSalary} / ${hrSummary.totalStaff}` : "—"}
                </strong>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-400"
                    style={{ width: `${salaryPct}%` }}
                  />
                </div>
              </div>

              <div className="staff-snap-item shrink-0 w-[56%] rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-amber-200">
                  હાલની યાદી (ફિલ્ટર)
                </span>
                <strong className="mt-0.5 block text-lg font-black text-amber-300">
                  {total.toLocaleString("en-IN")}
                </strong>
                <span className="mt-0.5 block text-[10px] text-sky-100 truncate">
                  {designation || "બધા હોદ્દા"}
                </span>
              </div>
            </div>

            {/* Mobile App-Drawer Horizontal Icon Strip for 9 HR Tools */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold text-sky-200/90">
                <span>HR ક્વિક એપ્સ (9)</span>
                <span className="text-amber-300/90">સ્વાઈપ કરો →</span>
              </div>
              <div className="-mx-3.5 px-3.5 flex gap-2.5 overflow-x-auto staff-snap-rail pb-1">
                {HR_TOOLS.map((tool) => (
                  <Link
                    key={tool.href}
                    href={tool.href}
                    className="staff-snap-item staff-tactile flex w-[4.8rem] shrink-0 flex-col items-center gap-1.5 rounded-2xl border border-white/12 bg-white/8 px-1.5 py-2.5 text-center hover:bg-white/15"
                  >
                    <span
                      className={cn(
                        "inline-flex h-9 w-9 items-center justify-center rounded-xl border",
                        tool.tileBg,
                      )}
                    >
                      <tool.icon className="h-4 w-4" />
                    </span>
                    <span className="text-[10px] font-bold leading-tight text-slate-100 truncate w-full">
                      {tool.shortLabel}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </div>

          {/* Tablet / Desktop Layout (sm+) */}
          <div className="hidden sm:grid gap-4 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300">
                <Users className="h-3.5 w-3.5" />
                સ્ટાફ ડિરેક્ટરી અને HR વ્યવસ્થાપન
              </span>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
                કુલ {hrSummary?.totalStaff ?? total} સક્રિય સ્ટાફ સભ્યો
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                શિક્ષકો, આચાર્ય, સુપરવાઇઝર, ક્લાર્ક અને સેવકગણની વિગતો, માસિક હાજરી, પગાર સ્લિપ, સર્વિસ રજિસ્ટર અને પોર્ટલ લોગિન એક જ જગ્યાએથી મેનેજ કરો.
              </p>

              {/* HR Quick Tools Strip */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {HR_TOOLS.map((tool) => (
                  <Link
                    key={tool.href}
                    href={tool.href}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-100 hover:bg-white/20 hover:text-white transition"
                  >
                    <tool.icon className="h-3.5 w-3.5 text-amber-300" />
                    {tool.label}
                  </Link>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 gap-2.5 tabular-nums">
              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  માસિક હાજરી નોંધાયેલ
                </span>
                <strong className="mt-0.5 block text-base sm:text-lg font-black text-white">
                  {hrSummary ? `${hrSummary.attendanceMarked} / ${hrSummary.totalStaff}` : "—"}
                </strong>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-400 to-sky-400"
                    style={{ width: `${attendancePct}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  માસિક નેટ પગાર
                </span>
                <strong className="mt-0.5 block text-base sm:text-lg font-black text-emerald-300">
                  ₹{(hrSummary?.totalNet ?? 0).toLocaleString("en-IN")}
                </strong>
                <span className="mt-0.5 block text-[10px] text-amber-200">
                  {hrSummary?.payrollPending ?? 0} બાકી · {hrSummary?.payrollPaid ?? 0} ચૂકવેલ
                </span>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  પગાર સ્ટ્રક્ચર સેટ
                </span>
                <strong className="mt-0.5 block text-base font-black text-white">
                  {hrSummary ? `${hrSummary.withSalary} / ${hrSummary.totalStaff}` : "—"}
                </strong>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-400"
                    style={{ width: `${salaryPct}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  હાલની યાદી (ફિલ્ટર)
                </span>
                <strong className="mt-0.5 block text-base font-black text-amber-300">
                  {total.toLocaleString("en-IN")}
                </strong>
                <span className="mt-0.5 block text-[10px] text-sky-200">
                  {designation || "બધા હોદ્દા"}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Featured Attendance & Payroll Quick Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
          <Link
            href="/staff/attendance"
            className="staff-tactile group rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-purple-50/70 p-3.5 sm:p-4 hover:border-violet-300 hover:shadow-md"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white shadow-xs">
                  <ClipboardList className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-black text-slate-900 text-sm sm:text-base group-hover:text-violet-800 truncate">
                    {t("staffHr.attendanceTitle")}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 line-clamp-1 sm:line-clamp-none">
                    {t("staffHr.attendanceCardDesc")}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="rounded-xl bg-violet-100 px-2.5 py-1 text-xs sm:text-sm font-black text-violet-800 tabular-nums">
                  {hrSummary?.attendanceMarked ?? 0}/{hrSummary?.totalStaff ?? 0}
                </span>
                <ChevronRight className="h-4 w-4 text-violet-400 sm:hidden" />
              </div>
            </div>
          </Link>

          <Link
            href="/staff/payroll"
            className="staff-tactile group rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50/70 p-3.5 sm:p-4 hover:border-emerald-300 hover:shadow-md"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                  <IndianRupee className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-black text-slate-900 text-sm sm:text-base group-hover:text-emerald-800 truncate">
                    {t("staffHr.payrollTitle")}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 line-clamp-1 sm:line-clamp-none">
                    {t("staffHr.payrollCardDesc")}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                <div className="text-right">
                  <p className="text-xs sm:text-base font-black text-emerald-800">
                    ₹{(hrSummary?.totalNet ?? 0).toLocaleString("en-IN")}
                  </p>
                  <p className="text-[10px] sm:text-[11px] font-bold text-amber-700">
                    {hrSummary?.payrollPending ?? 0} {t("staffHr.pending")}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 text-emerald-400 sm:hidden" />
              </div>
            </div>
          </Link>
        </div>

        {/* Sticky Glassmorphic Search & Controls Bar (Sticky on Mobile Phones, Static Card on Desktop) */}
        <Card className="staff-mobile-dock overflow-hidden rounded-2xl border-slate-200/90 shadow-sm">
          <div className="p-2.5 sm:p-4 space-y-2.5 sm:space-y-3">
            {/* Search Row + Mobile Quick Action Buttons */}
            <div className="flex items-center gap-2">
              <div className="flex-1 relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  ref={searchBoxRef}
                  placeholder={t("staffPage.searchPlaceholder")}
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setPage(1);
                  }}
                  className="w-full h-10 pl-9 pr-9 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      setSearch("");
                      setPage(1);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label="Clear search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Mobile Compact Filter Toggle + View Toggle */}
              <div className="flex items-center gap-1.5 md:hidden">
                <button
                  type="button"
                  onClick={() => setShowMobileFilters((v) => !v)}
                  className={cn(
                    "relative inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition",
                    showMobileFilters || activeFilterCount > 0
                      ? "border-[#0f294a] bg-[#0f294a] text-white"
                      : "border-slate-200 bg-white text-slate-700",
                  )}
                  aria-expanded={showMobileFilters}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>ફિલ્ટર</span>
                  {activeFilterCount > 0 && (
                    <span className="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-black text-slate-950">
                      {activeFilterCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setViewMode((v) => (v === "table" ? "cards" : "table"))
                  }
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#0f294a] hover:bg-slate-100"
                  title={viewMode === "table" ? "કાર્ડ વ્યૂ" : "લિસ્ટ વ્યૂ"}
                  aria-label="Switch view mode"
                >
                  {viewMode === "table" ? (
                    <LayoutGrid className="h-4 w-4" />
                  ) : (
                    <List className="h-4 w-4" />
                  )}
                </button>
              </div>

              {/* Desktop / Tablet Controls */}
              <div className="hidden md:flex flex-wrap items-center gap-2">
                <Select
                  options={[...STAFF_DESIGNATIONS]}
                  emptyLabel={t("staffPage.allDesignations")}
                  value={designation}
                  onChange={(e) => {
                    setDesignation(e.target.value);
                    setPage(1);
                  }}
                  className="w-44 h-10"
                />

                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                  <button
                    type="button"
                    onClick={() => setViewMode("table")}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition",
                      viewMode === "table"
                        ? "bg-[#0f294a] text-white"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    ટેબલ
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("cards")}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition",
                      viewMode === "cards"
                        ? "bg-[#0f294a] text-white"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    કાર્ડ
                  </button>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-10"
                  onClick={() => void fetchStaff()}
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                </Button>
              </div>
            </div>

            {/* Mobile Horizontal Swipeable Designation Rail (always 1 neat swipeable row on phone!) */}
            <div className="md:hidden -mx-2.5 px-2.5 flex items-center gap-1.5 overflow-x-auto staff-snap-rail">
              <button
                type="button"
                onClick={() => {
                  setDesignation("");
                  setPage(1);
                }}
                className={cn(
                  "staff-snap-item shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition",
                  !designation
                    ? "border-transparent bg-teal-600 text-white shadow-2xs"
                    : "border-slate-200 bg-slate-50 text-slate-700",
                )}
              >
                બધા હોદ્દા
              </button>
              {STAFF_DESIGNATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setDesignation(designation === d ? "" : d);
                    setPage(1);
                  }}
                  className={cn(
                    "staff-snap-item shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition",
                    designation === d
                      ? "border-transparent bg-[#0f294a] text-white shadow-2xs"
                      : "border-slate-200 bg-white text-slate-700",
                  )}
                >
                  {d}
                </button>
              ))}
            </div>

            {/* Mobile Collapsible Filter Drawer (Status + View Mode + Refresh) */}
            {showMobileFilters && (
              <div className="md:hidden rounded-xl border border-slate-200 bg-slate-50/90 p-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-slate-600">
                    સ્ટાફ સ્થિતિ
                  </span>
                  <div className="inline-flex rounded-full border border-slate-200 bg-white p-0.5">
                    {(
                      [
                        { id: "active" as const, label: "સક્રિય જ" },
                        { id: "all" as const, label: "બધા (નિષ્ક્રિય સહિત)" },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setActiveFilter(st.id);
                          setPage(1);
                        }}
                        className={cn(
                          "rounded-full px-2.5 py-1 text-[11px] font-bold transition",
                          activeFilter === st.id
                            ? "bg-[#0f294a] text-white"
                            : "text-slate-600",
                        )}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode("table")}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                        viewMode === "table"
                          ? "bg-teal-600 text-white"
                          : "text-slate-600",
                      )}
                    >
                      <List className="h-3 w-3" />
                      કોમ્પેક્ટ લિસ્ટ
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("cards")}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                        viewMode === "cards"
                          ? "bg-teal-600 text-white"
                          : "text-slate-600",
                      )}
                    >
                      <LayoutGrid className="h-3 w-3" />
                      પ્રોફાઈલ કાર્ડ
                    </button>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => void fetchStaff()}
                  >
                    <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} />
                    રિફ્રેશ
                  </Button>
                </div>
              </div>
            )}

            {/* Desktop Designation & Status Filter Chips */}
            <div className="hidden md:flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDesignation("");
                    setPage(1);
                  }}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-bold transition",
                    !designation
                      ? "border-transparent bg-teal-600 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-300",
                  )}
                >
                  બધા હોદ્દા
                </button>
                {STAFF_DESIGNATIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setDesignation(designation === d ? "" : d);
                      setPage(1);
                    }}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-bold transition",
                      designation === d
                        ? "border-transparent bg-[#0f294a] text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-teal-300",
                    )}
                  >
                    {d}
                  </button>
                ))}
              </div>

              <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5">
                {(
                  [
                    { id: "active" as const, label: "સક્રિય જ" },
                    { id: "all" as const, label: "બધા (નિષ્ક્રિય સહિત)" },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setActiveFilter(st.id);
                      setPage(1);
                    }}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[11px] font-bold transition",
                      activeFilter === st.id
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600",
                    )}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>

        {/* Directory Area */}
        <Card className="overflow-hidden rounded-2xl border-slate-200/90 shadow-sm">
          {loading && staff.length === 0 ? (
            <div className="flex h-48 items-center justify-center">
              <Spinner size="md" />
            </div>
          ) : !loading && staff.length === 0 ? (
            <div className="px-4 py-14 text-center">
              <Users className="mx-auto mb-2 h-10 w-10 text-slate-300" />
              <p className="text-sm font-semibold text-slate-500">
                {t("staffPage.noStaff")}
              </p>
              <Link href="/staff/new" className="mt-3 inline-block">
                <Button size="sm">
                  <Plus className="h-4 w-4" />
                  {t("staffPage.addStaff")}
                </Button>
              </Link>
            </div>
          ) : (
            <>
              {viewMode === "cards" ? (
                /* Rich Showcase Cards (Mobile 1-col Showcase + Tablet 2-col + Desktop 3-col) */
                <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3 sm:p-4 bg-slate-50/50 sm:bg-white">
                  {staff.map((s) => {
                    const primary = staffPrimaryName(s);
                    const secondary = staffSecondaryName(s);
                    const photoSrc = staffPhotoPublicUrl(s.photoPath);
                    const classCount =
                      (s._count?.classes ?? 0) + (s._count?.supervisorClasses ?? 0);
                    const roleSummary = getStaffRoleWork(s.designation)[0];
                    return (
                      <article
                        key={s.id}
                        className="staff-tactile relative overflow-hidden flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs hover:border-teal-300 hover:shadow-md"
                      >
                        {/* Role-colored top gradient accent ribbon */}
                        <div
                          className={cn(
                            "absolute inset-x-0 top-0 h-1 bg-gradient-to-r",
                            designationRibbon(s.designation),
                          )}
                        />

                        <div className="flex items-start justify-between gap-2 pt-0.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative shrink-0">
                              <ClickableStaffPhoto
                                src={photoSrc}
                                name={primary}
                                subtitle={[s.designation, s.employeeId]
                                  .filter(Boolean)
                                  .join(" · ")}
                                initial={staffInitial(s)}
                              />
                              <span
                                className={cn(
                                  "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white",
                                  s.isActive ? "bg-emerald-500" : "bg-slate-400",
                                )}
                              />
                            </div>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => setQuickPreviewStaff(s)}
                                className="text-left text-sm font-black text-slate-900 hover:text-teal-700 truncate block w-full"
                              >
                                {primary}
                              </button>
                              {secondary && (
                                <p className="text-[11px] text-slate-500 truncate">
                                  {secondary}
                                </p>
                              )}
                            </div>
                          </div>
                          <span
                            className={cn(
                              "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-extrabold",
                              s.isActive
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-slate-200 bg-slate-100 text-slate-500",
                            )}
                          >
                            {s.isActive ? t("common.active") : t("common.inactive")}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold",
                              designationTone(s.designation),
                            )}
                          >
                            {s.designation || "—"}
                          </span>
                          {s.employeeId && (
                            <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                              {s.employeeId}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-bold text-indigo-800">
                            <GraduationCap className="h-3 w-3" />
                            {classCount} વર્ગ
                          </span>
                        </div>

                        {roleSummary && (
                          <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 line-clamp-1 border border-slate-100">
                            {roleSummary}
                          </p>
                        )}

                        <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-2.5 py-2 text-[11px] text-slate-600">
                          <span className="truncate flex items-center gap-1 font-mono font-semibold">
                            <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                            {s.mobileNumber || "—"}
                          </span>
                          <span className="text-right font-bold text-emerald-700 tabular-nums">
                            {s.monthlySalary && s.monthlySalary > 0
                              ? `₹${Math.round(s.monthlySalary).toLocaleString("en-IN")}`
                              : "પગાર —"}
                          </span>
                          {s.email && (
                            <span className="col-span-2 truncate flex items-center gap-1 font-mono text-[10px] text-slate-500">
                              <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                              {s.email}
                            </span>
                          )}
                        </div>

                        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                          {s.mobileNumber && (
                            <a href={`tel:${s.mobileNumber}`} className="sm:hidden">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-9 px-2.5 border-emerald-200 bg-emerald-50 text-emerald-800"
                              >
                                <Phone className="h-3.5 w-3.5" />
                              </Button>
                            </a>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-9 sm:h-8 flex-1 text-xs border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100"
                            onClick={() => setQuickPreviewStaff(s)}
                          >
                            <Sparkles className="h-3 w-3 text-sky-600" />
                            ઝલક
                          </Button>
                          {isAdmin && (
                            <Link href={`/staff/${s.id}/account`}>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-9 sm:h-8 px-2.5 text-teal-700 border-teal-200 hover:bg-teal-50"
                                title={t("accountSettings.loginPasswordAction")}
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                              </Button>
                            </Link>
                          )}
                          <Link href={`/staff/${s.id}/edit`}>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              className="h-9 sm:h-8 px-2.5 text-xs"
                            >
                              <Edit className="h-3.5 w-3.5" />
                              {t("common.edit")}
                            </Button>
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden lg:block">
                    <GlobalDataTable
                      data={staff}
                      columns={columns}
                      loading={loading}
                      emptyText={t("staffPage.noStaff")}
                      manualPagination
                      hidePagination
                      totalRows={total}
                      pageSize={pageSize}
                      pageIndex={Math.max(page - 1, 0)}
                      onPageChange={(idx) => setPage(idx + 1)}
                      className="rounded-none border-0 shadow-none"
                    />
                  </div>

                  {/* Mobile / Tablet Compact Contacts-Style List View */}
                  <div className="divide-y divide-slate-100 lg:hidden">
                    {staff.map((s) => {
                      const primary = staffPrimaryName(s);
                      const secondary = staffSecondaryName(s);
                      const photoSrc = staffPhotoPublicUrl(s.photoPath);
                      const classCount =
                        (s._count?.classes ?? 0) + (s._count?.supervisorClasses ?? 0);
                      return (
                        <article
                          key={s.id}
                          className="staff-tactile px-3 py-3 space-y-2 hover:bg-slate-50/70"
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div
                              onClick={() => setQuickPreviewStaff(s)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setQuickPreviewStaff(s);
                                }
                              }}
                              className="flex flex-1 items-center gap-3 min-w-0 cursor-pointer"
                            >
                              <div className="relative shrink-0">
                                <ClickableStaffPhoto
                                  src={photoSrc}
                                  name={primary}
                                  subtitle={[s.designation, s.employeeId]
                                    .filter(Boolean)
                                    .join(" · ")}
                                  initial={staffInitial(s)}
                                />
                                <span
                                  className={cn(
                                    "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white",
                                    s.isActive ? "bg-emerald-500" : "bg-slate-400",
                                  )}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-black text-slate-900">
                                  {primary}
                                </p>
                                {secondary && (
                                  <p className="truncate text-[11px] text-slate-500">
                                    {secondary}
                                  </p>
                                )}
                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                  <span
                                    className={cn(
                                      "inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold",
                                      designationTone(s.designation),
                                    )}
                                  >
                                    {s.designation || "—"}
                                  </span>
                                  {s.employeeId && (
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                                      {s.employeeId}
                                    </span>
                                  )}
                                  {classCount > 0 && (
                                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                                      {classCount} વર્ગ
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Quick Right Call + Preview Chevron */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              {s.mobileNumber && (
                                <a
                                  href={`tel:${s.mobileNumber}`}
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 active:scale-95 transition"
                                  aria-label={`Call ${primary}`}
                                  title={s.mobileNumber}
                                >
                                  <Phone className="h-4 w-4" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => setQuickPreviewStaff(s)}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 active:scale-95 transition"
                                aria-label={`Preview ${primary}`}
                              >
                                <ChevronRight className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          {/* Compact inline quick links */}
                          <div className="flex items-center justify-between gap-2 pl-[3.25rem]">
                            <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 tabular-nums">
                              {s.mobileNumber && (
                                <span className="font-mono">{s.mobileNumber}</span>
                              )}
                              {s.monthlySalary && s.monthlySalary > 0 ? (
                                <span className="text-emerald-700 font-bold">
                                  · ₹{Math.round(s.monthlySalary).toLocaleString("en-IN")}
                                </span>
                              ) : null}
                            </div>

                            <div className="flex items-center gap-1.5">
                              {isAdmin && (
                                <Link
                                  href={`/staff/${s.id}/account`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 text-[11px] font-bold text-teal-800"
                                >
                                  <KeyRound className="h-3 w-3" />
                                  લોગિન
                                </Link>
                              )}
                              <Link
                                href={`/staff/${s.id}/edit`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-800"
                              >
                                <Edit className="h-3 w-3" />
                                {t("common.edit")}
                              </Link>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Unified Responsive Pagination Bar */}
              <StudentsPaginationBar
                page={page}
                total={total}
                pageSize={pageSize}
                loading={loading}
                onPageChange={(nextPage) => setPage(nextPage)}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
              />
            </>
          )}
        </Card>
      </div>

      {/* Floating Mobile Bottom Thumb Dock (< sm only) */}
      <div className="fixed bottom-[max(0.85rem,env(safe-area-inset-bottom))] left-1/2 z-30 -translate-x-1/2 sm:hidden">
        <div className="staff-mobile-dock-bar inline-flex items-center gap-1 rounded-full bg-[#08172b]/95 px-2 py-1.5 text-white backdrop-blur-md">
          <button
            type="button"
            onClick={() => {
              searchBoxRef.current?.focus();
              searchBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            }}
            className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-sky-100 hover:bg-white/10 active:scale-95 transition"
          >
            <Search className="h-3.5 w-3.5 text-sky-300" />
            શોધો
          </button>

          <button
            type="button"
            onClick={() => setViewMode((v) => (v === "table" ? "cards" : "table"))}
            className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white active:scale-95 transition"
          >
            {viewMode === "table" ? (
              <>
                <LayoutGrid className="h-3.5 w-3.5 text-amber-300" />
                કાર્ડ
              </>
            ) : (
              <>
                <List className="h-3.5 w-3.5 text-teal-300" />
                લિસ્ટ
              </>
            )}
          </button>

          <Link
            href="/staff/new"
            className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-3.5 py-1.5 text-[11px] font-black text-white shadow-sm active:scale-95 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            નવો સ્ટાફ
          </Link>
        </div>
      </div>

      {/* Staff Quick Preview Modal */}
      <StaffQuickPreviewModal
        staff={quickPreviewStaff}
        isAdmin={isAdmin}
        onClose={() => setQuickPreviewStaff(null)}
      />
    </PageShell>
  );
}
