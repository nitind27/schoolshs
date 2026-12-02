"use client";

import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Award,
  BookOpen,
  CalendarCheck2,
  ClipboardList,
  Download,
  FileCheck2,
  FileSpreadsheet,
  GraduationCap,
  Landmark,
  Printer,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import type { GovCommandData } from "@/components/dashboard/gov-inspection-print";

export function GovReportsHub({
  govCommand,
  completionRate,
  onPrintInspection,
}: {
  govCommand: GovCommandData | null;
  completionRate: number;
  onPrintInspection: () => void;
}) {
  const udisePct = govCommand?.udiseCompliance.overallReadinessPct ?? 0;
  const attnPct = govCommand?.todayAttendance.presentPercent ?? 0;
  const passPct = govCommand?.academicsSummary.passPercent ?? 0;
  const avgPct = govCommand?.academicsSummary.avgPercent ?? 0;
  const passed = govCommand?.academicsSummary.passed ?? 0;
  const failed = govCommand?.academicsSummary.failed ?? 0;
  const totalEvaluated = Math.max(1, passed + failed);

  const healthScore = govCommand
    ? Math.round((udisePct + completionRate + attnPct) / 3)
    : Math.round(completionRate);

  const registersGrid = [
    {
      title: "DEO નિરીક્ષણ પત્રક",
      sub: "Live A4 Preview & Print",
      badge: "A4 Print",
      icon: Printer,
      tone: "from-[#0f294a] to-sky-700",
      onClick: onPrintInspection,
    },
    {
      title: "માસિક હાજરી પત્રક",
      sub: "Monthly Attendance Report",
      badge: "PDF / Print",
      icon: CalendarCheck2,
      tone: "from-emerald-600 to-teal-700",
      href: "/certificates/monthly-reports",
    },
    {
      title: "દૈનિક હાજરી બુક",
      sub: "Daily Attendance Register",
      badge: "Daily Book",
      icon: ClipboardList,
      tone: "from-sky-600 to-blue-700",
      href: "/certificates/daily-attendance-book",
    },
    {
      title: "વર્ગ રજિસ્ટર (CR)",
      sub: "Class-Wise Master Register",
      badge: "Register",
      icon: BookOpen,
      tone: "from-indigo-600 to-violet-700",
      href: "/certificates/class-register",
    },
    {
      title: "જનરલ રજિસ્ટર (GR)",
      sub: `${govCommand?.governanceFeed.grCount ?? 0} Entries Recorded`,
      badge: "Official GR",
      icon: Landmark,
      tone: "from-amber-600 to-orange-700",
      href: "/certificates/general-register",
    },
    {
      title: "પરિણામ & માર્કશીટ",
      sub: `${govCommand?.academicsSummary.publishedExams ?? 0}/${govCommand?.academicsSummary.totalExams ?? 0} Published`,
      badge: "QR Verified",
      icon: Award,
      tone: "from-purple-600 to-fuchsia-700",
      href: "/results",
    },
    {
      title: "સ્કોલરશિપ એક્સપોર્ટ",
      sub: "Bulk Portal CSV / Excel",
      badge: "Export",
      icon: Download,
      tone: "from-cyan-600 to-sky-700",
      href: "/export",
    },
    {
      title: "એકાઉન્ટ્સ & CA Pack",
      sub: `${govCommand?.governanceFeed.accounting.vouchersVerified ?? 0}/${govCommand?.governanceFeed.accounting.vouchersTotal ?? 0} Verified`,
      badge: "Audit Ready",
      icon: FileSpreadsheet,
      tone: "from-teal-600 to-emerald-700",
      href: "/accounting/reports",
    },
    {
      title: "લાઇવ ફેરફાર ઓડિટ લોગ",
      sub: "Record Change History",
      badge: "Audit Trail",
      icon: Activity,
      tone: "from-rose-600 to-pink-700",
      href: "/activity/changes",
    },
  ];

  return (
    <div className="space-y-4 mb-5">
      {/* 1. Executive Analytical Scorecard Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#0f294a] via-[#133863] to-[#0e4a5c] text-white p-4 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-amber-300">શાળા તૈયારી ઇન્ડેક્સ</p>
              <p className="text-[11px] text-slate-200">Overall School Health Score</p>
            </div>
            <span className="h-9 w-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <TrendingUp className="h-4 w-4 text-amber-300" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2 tabular-nums">
            <span className="text-3xl font-black">{healthScore}%</span>
            <span className="text-[11px] font-semibold text-emerald-200">
              UDISE+ {udisePct}% • Scholarship {completionRate}%
            </span>
          </div>
          <div className="mt-2.5 h-1.5 rounded-full bg-white/20 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
              style={{ width: `${Math.min(100, healthScore)}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 via-white to-white p-4 shadow-xs hover:shadow-md transition-all">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-emerald-950">અકાદમિક પરિણામ વિશ્લેષણ</p>
              <p className="text-[11px] text-emerald-700">Pass Rate &amp; Average Score</p>
            </div>
            <span className="h-9 w-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Award className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2 tabular-nums">
            <div>
              <span className="text-2xl font-black text-slate-900">{passPct}%</span>
              <span className="ml-1.5 text-xs font-bold text-slate-500">પાસ</span>
            </div>
            <span className="text-xs font-bold text-indigo-700">Avg: {avgPct}%</span>
          </div>
          <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden flex">
            <div
              className="h-full bg-emerald-600"
              style={{ width: `${(passed / totalEvaluated) * 100}%` }}
            />
            <div
              className="h-full bg-rose-500"
              style={{ width: `${(failed / totalEvaluated) * 100}%` }}
            />
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] font-semibold text-slate-600 tabular-nums">
            <span className="text-emerald-700">પાસ: {passed}</span>
            <span className="text-rose-700">નાપાસ: {failed}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/90 via-white to-white p-4 shadow-xs hover:shadow-md transition-all">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-indigo-950">બોર્ડ SSC / HSC સ્થિતિ</p>
              <p className="text-[11px] text-indigo-700">Std 10 &amp; Std 12 Readiness</p>
            </div>
            <span className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <GraduationCap className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 space-y-1.5 text-xs font-bold tabular-nums">
            <div className="flex items-center justify-between text-slate-800">
              <span>ધોરણ 10 Seat Ready:</span>
              <span className="text-indigo-700">
                {govCommand?.academicsSummary.board.std10SeatReady ?? 0}/
                {govCommand?.academicsSummary.board.std10Total ?? 0}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-800">
              <span>ધોરણ 12 Seat Ready:</span>
              <span className="text-violet-700">
                {govCommand?.academicsSummary.board.std12SeatReady ?? 0}/
                {govCommand?.academicsSummary.board.std12Total ?? 0}
              </span>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>
              GSEB Fetched:{" "}
              {(govCommand?.academicsSummary.board.std10GsebFetched ?? 0) +
                (govCommand?.academicsSummary.board.std12GsebFetched ?? 0)}
            </span>
            <Link href="/students/board-records" className="text-indigo-700 font-bold hover:underline">
              Open →
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/90 via-white to-white p-4 shadow-xs hover:shadow-md transition-all">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-amber-950">UDISE+ &amp; રજિસ્ટર ઓડિટ</p>
              <p className="text-[11px] text-amber-800">PEN · APAAR · GR · Vouchers</p>
            </div>
            <span className="h-9 w-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 space-y-1.5 text-xs font-bold tabular-nums">
            <div className="flex items-center justify-between text-slate-800">
              <span>PEN / APAAR Ready:</span>
              <span>
                {govCommand?.udiseCompliance.withPen ?? 0} / {govCommand?.udiseCompliance.withApaar ?? 0}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-800">
              <span>Vouchers Verified:</span>
              <span className="text-emerald-700">
                {govCommand?.governanceFeed.accounting.vouchersVerified ?? 0}/
                {govCommand?.governanceFeed.accounting.vouchersTotal ?? 0}
              </span>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>GR: {govCommand?.governanceFeed.grCount ?? 0} • LC: {govCommand?.governanceFeed.lcDraftCount ?? 0}</span>
            <Link href="/accounting/ca-pack" className="text-amber-800 font-bold hover:underline">
              CA Pack →
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Official Government Registers & Print Launchpad */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-5 w-5 text-[#0f294a]" />
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                સરકારી રજિસ્ટર, પત્રકો અને ઓડિટ એક્સપોર્ટ સેન્ટર • Official Print &amp; Export Hub
              </h3>
              <p className="text-xs text-slate-500">
                ૧-ક્લિકમાં DEO નિરીક્ષણ પત્રક, માસિક હાજરી, જનરલ રજિસ્ટર, CA ઓડિટ અને બલ્ક એક્સપોર્ટ ખોલો
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {registersGrid.map((item) => {
            const Icon = item.icon;
            const inner = (
              <>
                <span
                  className={`h-10 w-10 rounded-xl bg-gradient-to-br ${item.tone} text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-1.5">
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                      {item.title}
                    </span>
                    <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 shrink-0">
                      {item.badge}
                    </span>
                  </span>
                  <span className="block text-[11px] font-medium text-slate-500 truncate mt-0.5">
                    {item.sub}
                  </span>
                </span>
                <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-slate-800 shrink-0 transition-colors" />
              </>
            );
            const cls =
              "group rounded-2xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-slate-300 p-3.5 flex items-center gap-3 text-left shadow-2xs hover:shadow-md hover:-translate-y-0.5 transition-all";
            return item.onClick ? (
              <button key={item.title} type="button" onClick={item.onClick} className={cls}>
                {inner}
              </button>
            ) : (
              <Link key={item.title} href={item.href || "/dashboard"} className={cls}>
                {inner}
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
