"use client";

import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Landmark,
  Printer,
  QrCode,
  Smartphone,
  UserPlus,
} from "lucide-react";
import { ReleaseResultLinkButton } from "@/components/results/release-result-link-button";
import type { GovCommandData } from "@/components/dashboard/gov-inspection-print";

function CircularRingGauge({
  percent,
  strokeColor,
  trackColor = "#e2e8f0",
  size = 64,
}: {
  percent: number;
  strokeColor: string;
  trackColor?: string;
  size?: number;
}) {
  const safe = Math.max(0, Math.min(100, percent));
  const strokeWidth = 6.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safe / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 0.5s ease" }}
        />
      </svg>
      <span className="absolute text-[11px] font-black text-slate-900 tabular-nums">
        {Math.round(safe)}%
      </span>
    </div>
  );
}

function pctBarTone(pct: number): string {
  if (pct >= 85) return "bg-emerald-600";
  if (pct >= 60) return "bg-amber-500";
  return "bg-rose-600";
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function GovSchoolIdentityRibbon({
  data,
  onPrintInspection,
}: {
  data: GovCommandData | null;
  onPrintInspection: () => void;
}) {
  if (!data) return null;
  const { schoolIdentity, todayIso } = data;
  const holiday = schoolIdentity.todayHoliday;

  return (
    <section
      aria-label="Official School Identity Strip"
      className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden"
    >
      {/* Subtle Official Tricolor + Navy Top Rule */}
      <div className="h-1 w-full bg-gradient-to-r from-orange-500 via-slate-100 to-emerald-600" />
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-slate-50 via-white to-teal-50/40">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f294a] text-white px-2.5 py-1 font-extrabold tracking-wide tabular-nums">
            <Landmark className="h-3.5 w-3.5 text-amber-300" />
            UDISE: {schoolIdentity.udiseCode || schoolIdentity.code || "-"}
          </span>
          {(schoolIdentity.taluka || schoolIdentity.district) && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-semibold text-slate-700">
              {[schoolIdentity.taluka, schoolIdentity.district].filter(Boolean).join(", ")}
            </span>
          )}
          <span
            className={`px-2.5 py-1 rounded-lg font-bold border ${
              holiday
                ? "bg-amber-50 border-amber-300 text-amber-900"
                : "bg-emerald-50 border-emerald-200 text-emerald-800"
            }`}
          >
            {holiday
              ? `રજા / Holiday: ${holiday.nameGu || holiday.name}`
              : `ચાલુ શાળા દિવસ • ${todayIso}`}
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 font-bold tabular-nums">
            <Smartphone className="h-3.5 w-3.5 text-teal-700" />
            App Teachers: {schoolIdentity.mobileAppTeachersActive}/{schoolIdentity.totalActiveTeachers}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/attendance"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors"
          >
            <CalendarDays className="h-3.5 w-3.5 text-teal-700" />
            દૈનિક હાજરી / Attendance
          </Link>
          <button
            type="button"
            onClick={onPrintInspection}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f294a] hover:bg-slate-800 text-white px-3.5 py-1.5 text-xs font-bold shadow-xs transition-colors"
          >
            <Printer className="h-3.5 w-3.5" />
            શાળા નિરીક્ષણ પત્રક / DEO Print
          </button>
        </div>
      </div>
    </section>
  );
}

export function GovCommandOverviewPanel({
  data,
  error,
  onRetry,
  staffTotal,
  staffMarked,
  scholarshipReadyPct,
  onPrintInspection,
}: {
  data: GovCommandData | null;
  error?: string | null;
  onRetry?: () => void;
  staffTotal: number;
  staffMarked: number;
  scholarshipReadyPct: number;
  onPrintInspection: () => void;
}) {
  if (!data) {
    if (error) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-6 text-center space-y-3">
          <p className="text-sm font-bold text-rose-800">
            શાળા કમાન્ડ ડેટા લોડ થઈ શક્યો નથી ({error})
          </p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white px-4 py-2 text-xs font-bold"
            >
              ફરી પ્રયાસ કરો / Retry
            </button>
          )}
        </div>
      );
    }
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        શાળા કમાન્ડ ડેટા લોડ થઈ રહ્યો છે... / Loading Government Command Summary...
      </div>
    );
  }

  const { todayAttendance, udiseCompliance, enrollmentMatrix, academicsSummary, governanceFeed } =
    data;

  const matrixTotals = enrollmentMatrix.reduce(
    (acc, r) => ({
      classCount: acc.classCount + r.classCount,
      boys: acc.boys + r.boys,
      girls: acc.girls + r.girls,
      total: acc.total + r.total,
      gen: acc.gen + r.gen,
      obc: acc.obc + r.obc,
      sc: acc.sc + r.sc,
      st: acc.st + r.st,
      todayPresent: acc.todayPresent + r.todayPresent,
      penReady: acc.penReady + r.penReady,
    }),
    { classCount: 0, boys: 0, girls: 0, total: 0, gen: 0, obc: 0, sc: 0, st: 0, todayPresent: 0, penReady: 0 },
  );

  const complianceItems = [
    {
      label: "PEN Number (UDISE+ 11-Digit)",
      done: udiseCompliance.withPen,
      missing: udiseCompliance.missingPen,
      total: udiseCompliance.total,
      href: "/students",
    },
    {
      label: "APAAR ID (One Nation One ID)",
      done: udiseCompliance.withApaar,
      missing: udiseCompliance.missingApaar,
      total: udiseCompliance.total,
      href: "/students",
    },
    {
      label: "Child UID (18-Digit Tracker)",
      done: udiseCompliance.withChildUid,
      missing: udiseCompliance.missingChildUid,
      total: udiseCompliance.total,
      href: "/students",
    },
    {
      label: "Bank A/c + IFSC Seeded",
      done: udiseCompliance.withBank,
      missing: udiseCompliance.missingBank,
      total: udiseCompliance.total,
      href: "/students/scholarship-gaps",
    },
    {
      label: "Student Passport Photo",
      done: udiseCompliance.withPhoto,
      missing: udiseCompliance.missingPhoto,
      total: udiseCompliance.total,
      href: "/id-cards",
    },
  ];

  const maxStdTotal = Math.max(1, ...enrollmentMatrix.map((r) => r.total));

  const quickDockItems = [
    {
      href: "/students/new",
      titleGu: "નવું એડમિશન",
      titleEn: "New Student",
      icon: UserPlus,
      tone: "from-sky-500 to-blue-600",
      bg: "bg-sky-50/70 border-sky-200 hover:border-sky-300",
    },
    {
      href: "/attendance",
      titleGu: "દૈનિક હાજરી",
      titleEn: "Attendance",
      icon: CalendarDays,
      tone: "from-emerald-500 to-teal-600",
      bg: "bg-emerald-50/70 border-emerald-200 hover:border-emerald-300",
    },
    {
      href: "/results",
      titleGu: "પરીક્ષા & QR",
      titleEn: "Results & QR",
      icon: QrCode,
      tone: "from-indigo-500 to-violet-600",
      bg: "bg-indigo-50/70 border-indigo-200 hover:border-indigo-300",
    },
    {
      href: "/certificates/lc",
      titleGu: "LC / દાખલો",
      titleEn: "Leaving Cert",
      icon: FileText,
      tone: "from-amber-500 to-orange-600",
      bg: "bg-amber-50/70 border-amber-200 hover:border-amber-300",
    },
    {
      href: "/id-cards",
      titleGu: "ID કાર્ડ પ્રિન્ટ",
      titleEn: "ID Cards",
      icon: CreditCard,
      tone: "from-cyan-500 to-sky-600",
      bg: "bg-cyan-50/70 border-cyan-200 hover:border-cyan-300",
    },
    {
      href: "/students/board-records",
      titleGu: "બોર્ડ SSC/HSC",
      titleEn: "Board Records",
      icon: GraduationCap,
      tone: "from-purple-500 to-fuchsia-600",
      bg: "bg-purple-50/70 border-purple-200 hover:border-purple-300",
    },
  ];

  return (
    <div className="space-y-5">
      {/* Morning Smart Alert Pills + Quick Launch Dock */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link
            href="/attendance"
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold border transition-colors ${
              todayAttendance.pendingClassesCount > 0
                ? "bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100"
                : "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
            }`}
          >
            {todayAttendance.pendingClassesCount > 0
              ? `⚠️ ${todayAttendance.pendingClassesCount} વર્ગની હાજરી બાકી`
              : `✅ બધા ${todayAttendance.totalClasses} વર્ગની હાજરી પૂર્ણ`}
          </Link>
          <Link
            href="/attendance/shortfall"
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 transition-colors"
          >
            📉 75% થી ઓછી હાજરી યાદી
          </Link>
          <Link
            href="/students/scholarship-gaps"
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold border border-sky-200 bg-sky-50 text-sky-900 hover:bg-sky-100 transition-colors"
          >
            🪪 UDISE+ Gaps: PEN {udiseCompliance.missingPen} · APAAR {udiseCompliance.missingApaar}
          </Link>
          {governanceFeed.upcomingHolidays[0] && (
            <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-bold border border-indigo-200 bg-indigo-50 text-indigo-900">
              📅 આગળની રજા: {governanceFeed.upcomingHolidays[0].date} ({governanceFeed.upcomingHolidays[0].nameGu || governanceFeed.upcomingHolidays[0].name})
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {quickDockItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`group rounded-2xl border ${item.bg} p-3 flex items-center gap-2.5 shadow-2xs hover:shadow-md hover:-translate-y-0.5 transition-all`}
              >
                <span
                  className={`h-9 w-9 rounded-xl bg-gradient-to-br ${item.tone} text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-extrabold text-slate-900 truncate">
                    {item.titleGu}
                  </span>
                  <span className="block text-[10px] font-semibold text-slate-500 truncate">
                    {item.titleEn}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 4 Live Executive Bento Cards with Ring Gauges (Zero Dummy Data) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* Card 1: Today's Live Attendance with Circular Ring */}
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 via-white to-white p-4 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-emerald-950">આજની લાઇવ હાજરી</p>
              <p className="text-[11px] text-emerald-700">Today&apos;s Student Attendance</p>
              <div className="mt-2.5 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-2xl font-black text-slate-900">
                  {todayAttendance.presentTotal.toLocaleString("en-IN")}
                </span>
                <span className="text-xs font-bold text-slate-500">
                  / {todayAttendance.enrolledTotal.toLocaleString("en-IN")}
                </span>
              </div>
            </div>
            <CircularRingGauge
              percent={todayAttendance.presentPercent}
              strokeColor="#059669"
              trackColor="#d1fae5"
              size={64}
            />
          </div>
          <div className="mt-3 pt-2.5 border-t border-emerald-100 flex flex-wrap items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 tabular-nums">
            <span>કુમાર {todayAttendance.presentBoys} • કન્યા {todayAttendance.presentGirls}</span>
            <span className={todayAttendance.pendingClassesCount > 0 ? "text-amber-700 font-bold" : "text-emerald-700"}>
              {todayAttendance.markedClassesCount}/{todayAttendance.totalClasses} વર્ગ ભરાયા
            </span>
          </div>
        </div>

        {/* Card 2: UDISE+ & APAAR Compliance with Circular Ring */}
        <div className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50/90 via-white to-white p-4 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-sky-950">UDISE+ & APAAR સ્કોર</p>
              <p className="text-[11px] text-sky-700">Govt Digital Compliance</p>
              <div className="mt-2.5 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-2xl font-black text-slate-900">
                  {udiseCompliance.withPen.toLocaleString("en-IN")}
                </span>
                <span className="text-xs font-bold text-slate-500">
                  PEN Ready
                </span>
              </div>
            </div>
            <CircularRingGauge
              percent={udiseCompliance.overallReadinessPct}
              strokeColor={udiseCompliance.overallReadinessPct >= 80 ? "#0284c7" : "#d97706"}
              trackColor="#e0f2fe"
              size={64}
            />
          </div>
          <div className="mt-3 pt-2.5 border-t border-sky-100 flex items-center justify-between text-[11px] font-semibold text-slate-600 tabular-nums">
            <span>APAAR: {udiseCompliance.withApaar}/{udiseCompliance.total}</span>
            <span>Bank: {udiseCompliance.withBank}/{udiseCompliance.total}</span>
          </div>
        </div>

        {/* Card 3: Exams & Scholarship */}
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/90 via-white to-white p-4 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-indigo-950">પરીક્ષા અને પરિણામ</p>
              <p className="text-[11px] text-indigo-700">Exams, Pass % & Scholarship</p>
            </div>
            <span className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Award className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-black text-slate-900">
              {academicsSummary.passPercent}%
            </span>
            <span className="text-xs font-bold text-slate-500">
              પાસ ({academicsSummary.publishedExams}/{academicsSummary.totalExams} Exams Published)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-indigo-100 overflow-hidden">
            <div
              className="h-full bg-indigo-600 rounded-full"
              style={{ width: `${Math.min(100, scholarshipReadyPct)}%` }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[11px] font-semibold text-slate-600 tabular-nums">
            <span>Scholarship Ready: {scholarshipReadyPct}%</span>
            <Link href="/results" className="text-indigo-700 font-bold hover:underline">
              Results →
            </Link>
          </div>
        </div>

        {/* Card 4: Staff, Registers & Accounts */}
        <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/90 via-white to-white p-4 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-amber-950">રજિસ્ટર, સ્ટાફ & હિસાબ</p>
              <p className="text-[11px] text-amber-800">GR, LC Drafts, Staff & Vouchers</p>
            </div>
            <span className="h-9 w-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <FileSpreadsheet className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-black text-slate-900">
              {governanceFeed.grCount.toLocaleString("en-IN")}
            </span>
            <span className="text-xs font-bold text-slate-500">
              GR Entries • {governanceFeed.lcDraftCount} LC Drafts
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-amber-100 overflow-hidden">
            <div
              className="h-full bg-amber-600 rounded-full"
              style={{ width: `${staffTotal > 0 ? Math.min(100, (staffMarked / staffTotal) * 100) : 0}%` }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[11px] font-semibold text-slate-600 tabular-nums">
            <span>Staff Marked: {staffMarked}/{staffTotal}</span>
            <span>Vouchers Pending: {governanceFeed.accounting.vouchersPending}</span>
          </div>
        </div>
      </section>

      {/* Row 2: Today's Pending Attendance + UDISE+ Compliance Bars */}
      <section className="grid lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle
                className={`h-5 w-5 ${
                  todayAttendance.pendingClassesCount > 0 ? "text-amber-600" : "text-emerald-600"
                }`}
              />
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  આજની વર્ગવાર હાજરી સ્ટેટસ • Daily Attendance Monitor
                </h3>
                <p className="text-xs text-slate-500">
                  Classes whose attendance for {data.todayIso} is still unmarked
                </p>
              </div>
            </div>
            <Link
              href="/attendance"
              className="text-xs font-bold text-teal-700 hover:underline shrink-0"
            >
              Open Register →
            </Link>
          </div>

          {todayAttendance.pendingClassesCount === 0 ? (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3 text-emerald-900 text-xs font-bold">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <span>આજે બધા સક્રિય વર્ગોની હાજરી ભરાઈ ગઈ છે! (All active classes marked today.)</span>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-bold text-amber-800">
                ⚠️ {todayAttendance.pendingClassesCount} વર્ગોમાં આજની હાજરી બાકી છે:
              </p>
              <div className="grid sm:grid-cols-2 gap-2">
                {todayAttendance.pendingClassList.map((c) => (
                  <Link
                    key={c.id}
                    href={`/attendance?classId=${c.id}`}
                    className="rounded-xl border border-amber-200 bg-amber-50/60 hover:bg-amber-100/70 px-3 py-2 flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 truncate">
                        {c.name || `ધો. ${c.standard} - ${c.section}`}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {c.teacherName || "Teacher unassigned"} • {c.enrolled} students
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-amber-800 shrink-0">ભરો →</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <Link href="/attendance/shortfall" className="font-semibold text-rose-700 hover:underline">
              • 75% થી ઓછી હાજરી યાદી (Shortfall Alert) જુઓ
            </Link>
            <Link href="/timetable" className="font-semibold text-slate-700 hover:underline">
              • સમયપત્રક (Timetable)
            </Link>
          </div>
        </div>

        {/* UDISE+ / APAAR Compliance Scorecard */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-[#0369a1]" />
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  UDISE+ / PEN / APAAR કમ્પ્લાયન્સ • Data Readiness
                </h3>
                <p className="text-xs text-slate-500">
                  Live verified fields across {udiseCompliance.total.toLocaleString("en-IN")} active students
                </p>
              </div>
            </div>
            <Link
              href="/students/scholarship-gaps"
              className="text-xs font-bold text-blue-700 hover:underline shrink-0"
            >
              Gap Desk →
            </Link>
          </div>

          <div className="space-y-2.5">
            {complianceItems.map((item) => {
              const p =
                item.total > 0 ? Math.round((item.done / item.total) * 1000) / 10 : 0;
              return (
                <Link key={item.label} href={item.href} className="block group">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-bold text-slate-700 group-hover:text-blue-700">
                      {item.label}
                    </span>
                    <span className="tabular-nums font-bold text-slate-900">
                      {item.done}/{item.total} ({p}%){" "}
                      {item.missing > 0 && (
                        <span className="text-rose-600 font-semibold">• {item.missing} બાકી</span>
                      )}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${pctBarTone(p)}`}
                      style={{ width: `${Math.min(100, p)}%` }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Visual Stacked Bar Chart: Standard-Wise Boys vs Girls Distribution */}
      {enrollmentMatrix.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-[#0f294a]" />
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  ધોરણવાર કુમાર – કન્યા સંખ્યા ગ્રાફ • Visual Enrollment Distribution
                </h3>
                <p className="text-xs text-slate-500">
                  Instant visual comparison across Standards with Boys / Girls split & Today&apos;s Attendance %
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-bold">
              <span className="inline-flex items-center gap-1.5 text-blue-700">
                <span className="h-2.5 w-2.5 rounded-sm bg-blue-600 inline-block" />
                કુમાર ({matrixTotals.boys})
              </span>
              <span className="inline-flex items-center gap-1.5 text-pink-700">
                <span className="h-2.5 w-2.5 rounded-sm bg-pink-500 inline-block" />
                કન્યા ({matrixTotals.girls})
              </span>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2.5">
            {enrollmentMatrix.map((row) => {
              const boysPct = (row.boys / maxStdTotal) * 100;
              const girlsPct = (row.girls / maxStdTotal) * 100;
              return (
                <div key={`bar-${row.standard}`} className="space-y-1">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="font-extrabold text-slate-800">ધોરણ {row.standard}</span>
                    <span className="text-[11px] font-semibold text-slate-600">
                      <span className="text-blue-700 font-bold">{row.boys}M</span> +{" "}
                      <span className="text-pink-700 font-bold">{row.girls}F</span> ={" "}
                      <span className="font-black text-slate-900">{row.total}</span>
                      {row.todayPresent > 0 && (
                        <span className="ml-1.5 text-emerald-700 font-bold">
                          ({row.todayPercent}% હાજર)
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{ width: `${boysPct}%` }}
                      title={`Boys: ${row.boys}`}
                    />
                    <div
                      className="h-full bg-pink-500 transition-all"
                      style={{ width: `${girlsPct}%` }}
                      title={`Girls: ${row.girls}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Row 3: Official DEO Register — Standard × Gender × Category Matrix Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-[#0f294a]" />
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                ધોરણ મુજબ સંખ્યા, કેટેગરી & હાજરી પત્રક • Class-Wise DEO Enrollment Matrix
              </h3>
              <p className="text-xs text-slate-500">
                Live breakdown of Boys, Girls, Categories (Gen / OBC / SC / ST), Today&apos;s Attendance & PEN Readiness
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onPrintInspection}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800"
          >
            <Printer className="h-3.5 w-3.5 text-[#0f294a]" />
            Print Inspection Patrak
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="bg-[#0f294a] text-white text-xs">
                <th className="p-2.5 text-left">ધોરણ / Standard</th>
                <th className="p-2.5 text-right">વર્ગ</th>
                <th className="p-2.5 text-right">કુમાર (Boys)</th>
                <th className="p-2.5 text-right">કન્યા (Girls)</th>
                <th className="p-2.5 text-right">કુલ (Total)</th>
                <th className="p-2.5 text-right">Gen</th>
                <th className="p-2.5 text-right">OBC</th>
                <th className="p-2.5 text-right">SC</th>
                <th className="p-2.5 text-right">ST</th>
                <th className="p-2.5 text-right">આજની હાજરી</th>
                <th className="p-2.5 text-right">PEN Ready</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 tabular-nums">
              {enrollmentMatrix.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-6 text-center text-slate-500">
                    કોઈ વર્ગ / વિદ્યાર્થી ડેટા ઉપલબ્ધ નથી.
                  </td>
                </tr>
              ) : (
                enrollmentMatrix.map((row) => (
                  <tr key={row.standard} className="hover:bg-slate-50/80">
                    <td className="p-2.5 font-extrabold text-slate-900">
                      <Link
                        href={`/students?standard=${encodeURIComponent(row.standard)}`}
                        className="hover:text-blue-700 hover:underline"
                      >
                        ધોરણ {row.standard}
                      </Link>
                    </td>
                    <td className="p-2.5 text-right text-slate-600">{row.classCount}</td>
                    <td className="p-2.5 text-right text-blue-700 font-semibold">{row.boys}</td>
                    <td className="p-2.5 text-right text-pink-700 font-semibold">{row.girls}</td>
                    <td className="p-2.5 text-right font-black text-slate-900">{row.total}</td>
                    <td className="p-2.5 text-right">{row.gen}</td>
                    <td className="p-2.5 text-right">{row.obc}</td>
                    <td className="p-2.5 text-right">{row.sc}</td>
                    <td className="p-2.5 text-right">{row.st}</td>
                    <td className="p-2.5 text-right font-semibold">
                      <span className={row.todayPercent >= 75 ? "text-emerald-700" : "text-slate-700"}>
                        {row.todayPresent} ({row.todayPercent}%)
                      </span>
                    </td>
                    <td className="p-2.5 text-right font-semibold">
                      {row.penReady} ({row.penPercent}%)
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {enrollmentMatrix.length > 0 && (
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-black text-slate-900 tabular-nums">
                  <td className="p-2.5">કુલ સરવાળો (Total)</td>
                  <td className="p-2.5 text-right">{matrixTotals.classCount}</td>
                  <td className="p-2.5 text-right text-blue-800">{matrixTotals.boys}</td>
                  <td className="p-2.5 text-right text-pink-800">{matrixTotals.girls}</td>
                  <td className="p-2.5 text-right">{matrixTotals.total}</td>
                  <td className="p-2.5 text-right">{matrixTotals.gen}</td>
                  <td className="p-2.5 text-right">{matrixTotals.obc}</td>
                  <td className="p-2.5 text-right">{matrixTotals.sc}</td>
                  <td className="p-2.5 text-right">{matrixTotals.st}</td>
                  <td className="p-2.5 text-right text-emerald-800">
                    {matrixTotals.todayPresent} (
                    {matrixTotals.total > 0
                      ? Math.round((matrixTotals.todayPresent / matrixTotals.total) * 1000) / 10
                      : 0}
                    %)
                  </td>
                  <td className="p-2.5 text-right">
                    {matrixTotals.penReady} (
                    {matrixTotals.total > 0
                      ? Math.round((matrixTotals.penReady / matrixTotals.total) * 1000) / 10
                      : 0}
                    %)
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* Row 4: Exams & Result Release + Board Std 10/12 + Live Audit Log & Holidays */}
      <section className="grid lg:grid-cols-2 gap-4">
        {/* Exams & Board Readiness */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-indigo-700" />
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  પરીક્ષાઓ, બોર્ડ તૈયારી & એપ લિંક • Exams & Board Tracker
                </h3>
                <p className="text-xs text-slate-500">
                  Quick exam oversight & instant App Notification Result Release
                </p>
              </div>
            </div>
            <Link href="/results" className="text-xs font-bold text-indigo-700 hover:underline shrink-0">
              All Results →
            </Link>
          </div>

          {(academicsSummary.board.std10Total > 0 || academicsSummary.board.std12Total > 0) && (
            <div className="grid grid-cols-2 gap-2.5">
              <Link
                href="/students/board-records"
                className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 hover:bg-indigo-100/60 transition-colors"
              >
                <div className="text-xs font-extrabold text-indigo-950">ધોરણ 10 બોર્ડ (SSC)</div>
                <div className="text-[11px] text-indigo-800 mt-1 tabular-nums">
                  Seat Ready: <b>{academicsSummary.board.std10SeatReady}/{academicsSummary.board.std10Total}</b> • GSEB:{" "}
                  <b>{academicsSummary.board.std10GsebFetched}</b>
                </div>
              </Link>
              <Link
                href="/students/board-records"
                className="rounded-xl border border-violet-200 bg-violet-50/70 p-3 hover:bg-violet-100/60 transition-colors"
              >
                <div className="text-xs font-extrabold text-violet-950">ધોરણ 12 બોર્ડ (HSC)</div>
                <div className="text-[11px] text-violet-800 mt-1 tabular-nums">
                  Seat Ready: <b>{academicsSummary.board.std12SeatReady}/{academicsSummary.board.std12Total}</b> • GSEB:{" "}
                  <b>{academicsSummary.board.std12GsebFetched}</b>
                </div>
              </Link>
            </div>
          )}

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {academicsSummary.exams.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                No exams configured for {data.academicYear} yet.
              </div>
            ) : (
              academicsSummary.exams.slice(0, 5).map((ex) => (
                <div
                  key={ex.examId}
                  className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-slate-900 truncate">
                        {ex.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          ex.isPublished
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {ex.isPublished ? "Published" : "Draft"}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Std {ex.standard || "-"} {ex.section || ""} • {ex.marksCount} mark entries
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {ex.classId && (
                      <Link
                        href={`/results/class/${ex.classId}`}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-700"
                      >
                        Open
                      </Link>
                    )}
                    <ReleaseResultLinkButton
                      examId={ex.examId}
                      classId={ex.classId || undefined}
                      standard={ex.standard}
                      buttonLabel="એપ લિંક"
                      compact
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Live Audit Trail + Upcoming Holidays + Registers */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-teal-700" />
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  તાજેતરની પ્રવૃત્તિ & રજા કેલેન્ડર • Audit Feed & Holidays
                </h3>
                <p className="text-xs text-slate-500">
                  Live record edits, GR/LC status, and upcoming school holidays
                </p>
              </div>
            </div>
            <Link href="/activity/changes" className="text-xs font-bold text-teal-700 hover:underline shrink-0">
              Full Log →
            </Link>
          </div>

          {/* Upcoming Holidays */}
          {governanceFeed.upcomingHolidays.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {governanceFeed.upcomingHolidays.slice(0, 3).map((h) => (
                <span
                  key={h.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900"
                >
                  <CalendarDays className="h-3 w-3 text-amber-700" />
                  {h.date}: {h.nameGu || h.name}
                </span>
              ))}
            </div>
          )}

          {/* Quick Register Links */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <Link
              href="/certificates/general-register"
              className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 p-2.5 transition-colors"
            >
              <div className="text-base font-black text-slate-900 tabular-nums">{governanceFeed.grCount}</div>
              <div className="text-[11px] font-bold text-slate-600">GR Register</div>
            </Link>
            <Link
              href="/certificates/lc"
              className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 p-2.5 transition-colors"
            >
              <div className="text-base font-black text-slate-900 tabular-nums">{governanceFeed.lcDraftCount}</div>
              <div className="text-[11px] font-bold text-slate-600">LC Drafts</div>
            </Link>
            <Link
              href="/accounting"
              className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 p-2.5 transition-colors"
            >
              <div className="text-base font-black text-slate-900 tabular-nums">
                {governanceFeed.accounting.vouchersVerified}/{governanceFeed.accounting.vouchersTotal}
              </div>
              <div className="text-[11px] font-bold text-slate-600">Audit Vouchers</div>
            </Link>
          </div>

          {/* Recent ChangeLog */}
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-56 overflow-y-auto">
            {governanceFeed.recentChanges.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                No recent changes logged yet.
              </div>
            ) : (
              governanceFeed.recentChanges.map((c) => (
                <div key={c.id} className="px-3.5 py-2 flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">
                      <FileCheck2 className="h-3.5 w-3.5 inline mr-1 text-teal-700" />
                      {c.targetLabel}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {c.actorName} ({c.actorRole}) • {c.summary}
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">
                    {formatShortTime(c.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
