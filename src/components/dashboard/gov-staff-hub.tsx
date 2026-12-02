"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookMarked,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  FileSpreadsheet,
  IndianRupee,
  Receipt,
  Search,
  Smartphone,
  Sparkles,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";

type QuickStaffRow = {
  id: string;
  firstName: string;
  lastName: string;
  firstNameGu?: string | null;
  lastNameGu?: string | null;
  designation: string;
  department?: string | null;
  mobileNumber?: string | null;
  employeeId?: string | null;
  isActive?: boolean;
};

function staffDisplayName(s: QuickStaffRow): string {
  const gu = [s.firstNameGu, s.lastNameGu].filter(Boolean).join(" ").trim();
  const en = [s.firstName, s.lastName].filter(Boolean).join(" ").trim();
  return gu || en || "સ્ટાફ સભ્ય";
}

function staffInitials(s: QuickStaffRow): string {
  const a = (s.firstName || s.firstNameGu || "S").charAt(0).toUpperCase();
  const b = (s.lastName || s.lastNameGu || "").charAt(0).toUpperCase();
  return `${a}${b}` || "S";
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString("en-IN")}`;
}

export function GovStaffHub({
  hrSummary,
  staffByDesignation,
  appTeachersActive,
  appTeachersTotal,
  onOpenDesignation,
  onOpenPayrollModal,
}: {
  hrSummary: {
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
  } | null;
  staffByDesignation: { designation: string; count: number }[];
  appTeachersActive: number;
  appTeachersTotal: number;
  onOpenDesignation: (designation: string) => void;
  onOpenPayrollModal: (kind: "payrollPaid" | "payrollPending") => void;
}) {
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<QuickStaffRow[]>([]);
  const [resultTotal, setResultTotal] = useState(0);

  const trimmed = query.trim();
  const showDropdown = trimmed.length >= 2;

  useEffect(() => {
    if (trimmed.length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      fetch(
        `/api/staff?search=${encodeURIComponent(trimmed)}&limit=6&active=true&lite=1`,
        { cache: "no-store" },
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (cancelled) return;
          setResults(Array.isArray(d?.staff) ? d.staff : []);
          setResultTotal(typeof d?.total === "number" ? d.total : 0);
        })
        .catch(() => {
          if (!cancelled) {
            setResults([]);
            setResultTotal(0);
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmed]);

  const totalStaff = hrSummary?.totalStaff || 0;
  const withSalary = hrSummary?.withSalary || 0;
  const salaryConfigPct = totalStaff > 0 ? Math.round((withSalary / totalStaff) * 100) : 0;
  const paidCount = hrSummary?.payrollPaid || 0;
  const pendingCount = hrSummary?.payrollPending || 0;
  const payrollPct = paidCount + pendingCount > 0 ? Math.round((paidCount / (paidCount + pendingCount)) * 100) : 0;

  const monthLabel = hrSummary
    ? new Date(hrSummary.year, Math.max(0, hrSummary.month - 1), 1).toLocaleString("en-IN", {
        month: "short",
        year: "numeric",
      })
    : "";

  const staffPowerTools = [
    {
      href: "/staff/register",
      title: "સર્વિસ રજિસ્ટર",
      sub: "Service Register",
      icon: BookMarked,
      tone: "from-indigo-500 to-blue-600",
    },
    {
      href: "/staff/salary-ledger",
      title: "પગાર ખાતાવહી",
      sub: "Salary Ledger",
      icon: ClipboardList,
      tone: "from-emerald-500 to-teal-600",
    },
    {
      href: "/staff/salary-certificate",
      title: "પગાર પ્રમાણપત્ર",
      sub: "Salary Certificate",
      icon: Award,
      tone: "from-amber-500 to-orange-600",
    },
    {
      href: "/staff/salary-statement",
      title: "માસિક પત્રક",
      sub: "Salary Statement",
      icon: FileSpreadsheet,
      tone: "from-violet-500 to-purple-600",
    },
    {
      href: "/staff/income-tax",
      title: "ઇન્કમ ટેક્સ",
      sub: "TDS / Form-16",
      icon: Receipt,
      tone: "from-sky-500 to-cyan-600",
    },
    {
      href: "/staff/holidays",
      title: "રજા કેલેન્ડર",
      sub: "Staff Holidays",
      icon: CalendarDays,
      tone: "from-rose-500 to-pink-600",
    },
  ];

  return (
    <div className="space-y-4">
      {/* 1. Instant Quick Staff Finder */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-xl bg-[#0f294a] text-white flex items-center justify-center shrink-0">
              <Search className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                તુરંત સ્ટાફ શોધો • Instant Staff &amp; Teacher Finder
              </h3>
              <p className="text-xs text-slate-500">
                શિક્ષક/કર્મચારીનું નામ, Teacher Code અથવા મોબાઇલ લખીને સીધું Profile કે Salary Slip ખોલો
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 px-3 py-1 text-[11px] font-bold text-teal-900 tabular-nums">
            <Smartphone className="h-3.5 w-3.5 text-teal-700" />
            App Login Active: {appTeachersActive}/{appTeachersTotal}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="શિક્ષકનું નામ, ટીચર કોડ (Code) અથવા મોબાઇલ નંબર લખો..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 focus:bg-white pl-10 pr-9 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0f294a]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label="Clear staff search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Link
            href={trimmed ? `/staff?search=${encodeURIComponent(trimmed)}` : "/staff"}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0f294a] hover:bg-slate-800 text-white px-4 py-2.5 text-xs font-bold shrink-0 transition-colors"
          >
            બધા સ્ટાફ ખોલો
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {showDropdown && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 divide-y divide-slate-200 overflow-hidden">
            {searching ? (
              <div className="p-4 text-center text-xs font-semibold text-slate-500">
                સ્ટાફ સભ્યો શોધાઈ રહ્યા છે...
              </div>
            ) : results.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                &ldquo;{trimmed}&rdquo; માટે કોઈ સ્ટાફ સભ્ય મળ્યો નથી.
              </div>
            ) : (
              <>
                {results.map((st) => (
                  <div
                    key={st.id}
                    className="px-3.5 py-2.5 bg-white hover:bg-slate-50/90 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-9 w-9 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black flex items-center justify-center shrink-0">
                        {staffInitials(st)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/staff/${st.id}`}
                            className="text-xs sm:text-sm font-extrabold text-slate-900 hover:text-blue-700 truncate"
                          >
                            {staffDisplayName(st)}
                          </Link>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-indigo-50 text-indigo-800 border-indigo-200">
                            {st.designation}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums truncate">
                          Code: {st.employeeId || "-"}
                          {st.department ? ` • ${st.department}` : ""}
                          {st.mobileNumber ? ` • 📞 ${st.mobileNumber}` : ""}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link
                        href={`/staff/${st.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 text-[11px] font-bold text-blue-800"
                      >
                        <UserCheck className="h-3 w-3" />
                        Profile
                      </Link>
                      <Link
                        href={`/staff/salary-slip?staffId=${st.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 px-2.5 py-1 text-[11px] font-bold text-violet-800"
                      >
                        <FileCheck2 className="h-3 w-3" />
                        Slip
                      </Link>
                      <Link
                        href="/staff/attendance"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-800"
                      >
                        <CalendarDays className="h-3 w-3" />
                        હાજરી
                      </Link>
                    </div>
                  </div>
                ))}
                {resultTotal > results.length && (
                  <div className="px-4 py-2 bg-slate-50 text-center">
                    <Link
                      href={`/staff?search=${encodeURIComponent(trimmed)}`}
                      className="text-xs font-bold text-[#0f294a] hover:underline"
                    >
                      બધા {resultTotal} મેચિંગ સ્ટાફ જુઓ →
                    </Link>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>

      {/* 2. Monthly Payroll & Salary Command Strip + Designation Quick Pills */}
      <section className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/60 via-white to-white p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-indigo-700" />
              <h3 className="text-sm font-black text-slate-900">
                માસિક પગાર સારાંશ {monthLabel ? `(${monthLabel})` : ""} • Payroll Pulse
              </h3>
            </div>
            <Link href="/staff/payroll" className="text-xs font-bold text-indigo-700 hover:underline">
              Payroll Manage →
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] font-bold text-slate-500">Gross Salary</div>
              <div className="mt-1 text-base sm:text-lg font-black text-slate-900">
                {formatInr(hrSummary?.totalGross || 0)}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <div className="text-[11px] font-bold text-emerald-800">Net Payable</div>
              <div className="mt-1 text-base sm:text-lg font-black text-emerald-900">
                {formatInr(hrSummary?.totalNet || 0)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenPayrollModal("payrollPaid")}
              className="rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100/70 p-3 text-left transition-colors"
            >
              <div className="text-[11px] font-bold text-blue-800">પગાર ચૂકવાયો</div>
              <div className="mt-1 text-base sm:text-lg font-black text-blue-900">
                {paidCount} ({payrollPct}%)
              </div>
            </button>
            <button
              type="button"
              onClick={() => onOpenPayrollModal("payrollPending")}
              className="rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100/70 p-3 text-left transition-colors"
            >
              <div className="text-[11px] font-bold text-amber-800">પગાર બાકી</div>
              <div className="mt-1 text-base sm:text-lg font-black text-amber-900">
                {pendingCount} Staff
              </div>
            </button>
          </div>

          <div className="pt-1 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Wallet className="h-3.5 w-3.5 text-indigo-600" />
                Salary Structure Configured: {withSalary}/{totalStaff} Staff ({salaryConfigPct}%)
              </span>
              <span className="text-emerald-700 inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" /> Paid {payrollPct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-indigo-600 rounded-full transition-all" style={{ width: `${salaryConfigPct}%` }} />
            </div>
          </div>
        </div>

        {/* Designation Quick Pills */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-emerald-700" />
              <h3 className="text-sm font-black text-slate-900">
                હોદ્દા પ્રમાણે સ્ટાફ • By Designation
              </h3>
            </div>
            <span className="text-[11px] font-bold text-slate-500">
              ક્લિક કરી યાદી જુઓ
            </span>
          </div>

          {staffByDesignation.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-center text-xs text-slate-500">
              હોદ્દા મુજબ સ્ટાફ ડેટા ઉપલબ્ધ નથી.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {staffByDesignation.map((row) => (
                <button
                  key={row.designation}
                  type="button"
                  onClick={() => onOpenDesignation(row.designation)}
                  className="group inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50 hover:border-emerald-300 px-3 py-1.5 text-xs font-extrabold text-slate-800 transition-all hover:-translate-y-0.5 tabular-nums"
                >
                  <span>{row.designation}</span>
                  <span className="rounded-lg bg-white group-hover:bg-emerald-600 group-hover:text-white border border-slate-200 group-hover:border-emerald-600 px-2 py-0.5 text-[11px] font-black text-slate-700 transition-colors">
                    {row.count}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 3. Staff Power Tools Dock */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-amber-600" />
          <h3 className="text-sm font-black text-slate-900">
            સ્ટાફ HR, પગાર અને રજિસ્ટર ટૂલ્સ • Staff Power Tools Dock
          </h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {staffPowerTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <Link
                key={tool.href}
                href={tool.href}
                className="group rounded-2xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-slate-300 p-3 flex items-center gap-2.5 shadow-2xs hover:shadow-md hover:-translate-y-0.5 transition-all"
              >
                <span
                  className={`h-9 w-9 rounded-xl bg-gradient-to-br ${tool.tone} text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-extrabold text-slate-900 truncate">
                    {tool.title}
                  </span>
                  <span className="block text-[10px] font-semibold text-slate-500 truncate">
                    {tool.sub}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
