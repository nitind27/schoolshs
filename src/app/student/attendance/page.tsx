"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarCheck2, CheckCircle2, XCircle, Clock3, Award, ChevronLeft, ChevronRight } from "lucide-react";
import {
  useStudentData,
  StudentLoading,
  StudentError,
  StudentPageHeader,
  StudentMetricCard,
  StudentSection,
  StudentEmptyState,
  StudentStatusPill,
} from "@/components/student-portal/student-portal-ui";
import { cn } from "@/lib/utils";

const MONTHS = [
  { num: 1, gu: "જાન્યુઆરી", en: "Jan" },
  { num: 2, gu: "ફેબ્રુઆરી", en: "Feb" },
  { num: 3, gu: "માર્ચ", en: "Mar" },
  { num: 4, gu: "એપ્રિલ", en: "Apr" },
  { num: 5, gu: "મે", en: "May" },
  { num: 6, gu: "જૂન", en: "Jun" },
  { num: 7, gu: "જુલાઈ", en: "Jul" },
  { num: 8, gu: "ઓગસ્ટ", en: "Aug" },
  { num: 9, gu: "સપ્ટેમ્બર", en: "Sep" },
  { num: 10, gu: "ઓક્ટોબર", en: "Oct" },
  { num: 11, gu: "નવેમ્બર", en: "Nov" },
  { num: 12, gu: "ડિસેમ્બર", en: "Dec" },
];

type AttendanceResponse = {
  month: number;
  year: number;
  present: number;
  absent: number;
  half: number;
  markedDays: number;
  notMarked: number;
  percent: number;
  monthTotal: number;
  prevTotal: number;
  cumulative: number;
  days: (string | null)[];
  yearMonths?: {
    month: number;
    present: number;
    absent: number;
    half: number;
    markedDays: number;
    percent: number;
    cumulative: number;
  }[];
  yearlyTotals?: {
    present: number;
    absent: number;
    half: number;
    markedDays: number;
    percent: number;
  };
  examAttendance?: {
    examId: string;
    examName: string;
    academicYear: string;
    sem1: { present: number | null; total: number | null };
    sem2: { present: number | null; total: number | null };
    annual: { present: number | null; total: number | null };
  }[];
};

function formatTermBucket(b: { present: number | null; total: number | null }) {
  if (b.present == null && b.total == null) return "—";
  if (b.present != null && b.total != null && b.total > 0) {
    const pct = Math.round((b.present / b.total) * 100);
    return `${b.present} / ${b.total} (${pct}%)`;
  }
  return `${b.present ?? "—"} / ${b.total ?? "—"}`;
}

export default function StudentAttendancePage() {
  const { loading: ctxLoading, error: ctxError } = useStudentData();
  const now = useMemo(() => new Date(), []);
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [year, setYear] = useState<number>(now.getFullYear());
  const [data, setData] = useState<AttendanceResponse | null>(null);
  const [fetching, setFetching] = useState<boolean>(true);
  const [fetchErr, setFetchErr] = useState<string>("");

  const loadMonth = useCallback(async (m: number, y: number) => {
    setFetching(true);
    setFetchErr("");
    try {
      const res = await fetch(`/api/student-portal/attendance?month=${m}&year=${y}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setFetchErr(json.error || "હાજરી લોડ થઈ શકી નથી");
      } else {
        setData(json);
      }
    } catch {
      setFetchErr("નેટવર્ક ખામી: હાજરી લોડ થઈ શકી નથી");
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadMonth(month, year);
    }, 0);
    return () => window.clearTimeout(id);
  }, [month, year, loadMonth]);

  if (ctxLoading) return <StudentLoading />;
  if (ctxError) return <StudentError message={ctxError} />;

  const daysInMonth = new Date(year, month, 0).getDate();
  const monthMeta = MONTHS.find((m) => m.num === month) || MONTHS[0];
  const years = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];

  const shiftMonth = (delta: number) => {
    let nextM = month + delta;
    let nextY = year;
    if (nextM < 1) {
      nextM = 12;
      nextY -= 1;
    } else if (nextM > 12) {
      nextM = 1;
      nextY += 1;
    }
    setMonth(nextM);
    setYear(nextY);
  };

  return (
    <div className="space-y-6">
      <StudentPageHeader
        backHref="/student"
        backLabel="ડેશબોર્ડ / Dashboard"
        icon={CalendarCheck2}
        title="દૈનિક હાજરી / My Attendance"
        subtitle="માસિક હાજરી પત્રક, કુલ ટકાવારી અને સત્રાંત પરીક્ષા મુજબ હાજરી વિગત"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-500"
            >
              {MONTHS.map((m) => (
                <option key={m.num} value={m.num}>
                  {m.gu} ({m.en})
                </option>
              ))}
            </select>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-500"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        }
      />

      {fetchErr && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          {fetchErr}
        </div>
      )}

      {/* Top Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StudentMetricCard
          label="માસિક હાજરી / Monthly %"
          value={fetching ? "..." : `${data?.percent ?? 0}%`}
          sub={`${monthMeta.gu} ${year} (${data?.markedDays ?? 0} દિવસ નોંધાયેલ)`}
          accent={(data?.percent ?? 0) >= 75 ? "emerald" : "amber"}
          icon={CalendarCheck2}
        />
        <StudentMetricCard
          label="હાજર / Present (P)"
          value={fetching ? "..." : data?.present ?? 0}
          sub={`કુલ સળંગ હાજરી: ${data?.cumulative ?? 0}`}
          accent="teal"
          icon={CheckCircle2}
        />
        <StudentMetricCard
          label="ગેરહાજર / Absent (A)"
          value={fetching ? "..." : data?.absent ?? 0}
          sub="રજા / ગેરહાજર દિવસ"
          accent="rose"
          icon={XCircle}
        />
        <StudentMetricCard
          label="અડધો દિવસ / Half Day (H)"
          value={fetching ? "..." : data?.half ?? 0}
          sub={
            data?.yearlyTotals
              ? `વાર્ષિક સરેરાશ: ${data.yearlyTotals.percent}%`
              : "વાર્ષિક હાજરી"
          }
          accent="amber"
          icon={Clock3}
        />
      </div>

      {/* Day-by-Day Attendance Grid */}
      <StudentSection
        title={`${monthMeta.gu} ${year} — દૈનિક હાજરી પત્રક`}
        description="દરેક તારીખની હાજરીની સ્થિતિ: P = હાજર, A = ગેરહાજર, H = અડધો દિવસ"
        icon={CalendarCheck2}
        action={
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700 border border-emerald-200">
              P: હાજર
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-rose-700 border border-rose-200">
              A: ગેરહાજર
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-amber-700 border border-amber-200">
              H: અડધો દિવસ
            </span>
          </div>
        }
      >
        {fetching && !data ? (
          <div className="py-10 text-center text-sm text-slate-500">હાજરી લોડ થઈ રહી છે...</div>
        ) : (
          <div className="grid grid-cols-5 gap-2.5 sm:grid-cols-7 md:grid-cols-10">
            {Array.from({ length: daysInMonth }, (_, idx) => {
              const dayNum = idx + 1;
              const val = data?.days?.[idx] || null;
              const dateObj = new Date(year, month - 1, dayNum);
              const isSunday = dateObj.getDay() === 0;
              const weekdayShort = ["રવિ", "સોમ", "મંગળ", "બુધ", "ગુરુ", "શુક્ર", "શનિ"][
                dateObj.getDay()
              ];

              return (
                <div
                  key={dayNum}
                  className={cn(
                    "flex flex-col items-center justify-between rounded-2xl border p-2.5 text-center transition",
                    val === "P" && "border-emerald-200 bg-emerald-50/80 text-emerald-900",
                    val === "A" && "border-rose-200 bg-rose-50/90 text-rose-900",
                    val === "H" && "border-amber-200 bg-amber-50/90 text-amber-900",
                    !val && isSunday && "border-slate-200 bg-slate-100/80 text-slate-500",
                    !val && !isSunday && "border-slate-200 bg-white text-slate-500",
                  )}
                >
                  <span className="text-[10px] font-semibold uppercase tracking-wide opacity-75">
                    {weekdayShort}
                  </span>
                  <span className="mt-0.5 text-base font-extrabold">{dayNum}</span>
                  <span
                    className={cn(
                      "mt-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                      val === "P" && "bg-emerald-600 text-white",
                      val === "A" && "bg-rose-600 text-white",
                      val === "H" && "bg-amber-500 text-white",
                      !val && "bg-slate-200/70 text-slate-500",
                    )}
                  >
                    {val || (isSunday ? "રવિ" : "—")}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </StudentSection>

      {/* Semester / Exam-wise Attendance */}
      {data?.examAttendance && data.examAttendance.length > 0 && (
        <StudentSection
          title="પરીક્ષા અને સત્ર મુજબ હાજરી / Term-wise Exam Attendance"
          description="પરિણામ કાર્ડ (Result Card) મુજબ પ્રથમ સત્ર, દ્વિતીય સત્ર અને વાર્ષિક હાજરી"
          icon={Award}
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {data.examAttendance.map((ex) => (
              <div
                key={ex.examId}
                className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
                  <div>
                    <h3 className="font-bold text-slate-900">{ex.examName}</h3>
                    <p className="text-xs text-slate-500">શૈક્ષણિક વર્ષ: {ex.academicYear}</p>
                  </div>
                  <StudentStatusPill variant="info">માર્કશીટ નોંધ</StudentStatusPill>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-white p-2.5 border border-slate-200/80">
                    <p className="text-[11px] font-semibold text-slate-500">પ્રથમ સત્ર (Sem 1)</p>
                    <p className="mt-1 text-sm font-extrabold text-slate-900">
                      {formatTermBucket(ex.sem1)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-slate-200/80">
                    <p className="text-[11px] font-semibold text-slate-500">દ્વિતીય સત્ર (Sem 2)</p>
                    <p className="mt-1 text-sm font-extrabold text-slate-900">
                      {formatTermBucket(ex.sem2)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-teal-50 p-2.5 border border-teal-200">
                    <p className="text-[11px] font-semibold text-teal-700">કુલ વાર્ષિક</p>
                    <p className="mt-1 text-sm font-extrabold text-teal-900">
                      {formatTermBucket(ex.annual)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </StudentSection>
      )}

      {/* Yearly Month-by-Month Summary */}
      <StudentSection
        title={`${year} — માસિક સરવાળો (Monthly Summary)`}
        description="વર્ષના જે મહિનાની હાજરી નોંધાઈ છે તે તમામ વિગત (મહિના પર ક્લિક કરીને કેલેન્ડર જુઓ)"
        icon={CalendarCheck2}
      >
        {!data?.yearMonths || data.yearMonths.length === 0 ? (
          <StudentEmptyState
            icon={CalendarCheck2}
            title={`${year} માં કોઈ હાજરી નોંધાઈ નથી`}
            description="જ્યારે તમારા વર્ગ શિક્ષક હાજરી પૂરશે ત્યારે દૈનિક અને માસિક વિગત અહીં દેખાશે."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 pr-4">મહિનો / Month</th>
                  <th className="py-2.5 px-3 text-center">હાજર (P)</th>
                  <th className="py-2.5 px-3 text-center">ગેરહાજર (A)</th>
                  <th className="py-2.5 px-3 text-center">અડધો (H)</th>
                  <th className="py-2.5 px-3 text-center">નોંધાયેલ દિવસ</th>
                  <th className="py-2.5 pl-3 text-right">ટકાવારી %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.yearMonths.map((row) => {
                  const mInfo = MONTHS.find((m) => m.num === row.month);
                  const isActive = row.month === month;
                  return (
                    <tr
                      key={row.month}
                      onClick={() => setMonth(row.month)}
                      className={cn(
                        "cursor-pointer transition hover:bg-teal-50/60",
                        isActive && "bg-teal-50/90 font-semibold",
                      )}
                    >
                      <td className="py-3 pr-4 font-semibold text-slate-900">
                        {mInfo ? `${mInfo.gu} (${mInfo.en})` : `Month ${row.month}`}
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-emerald-700">
                        {row.present}
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-rose-600">
                        {row.absent}
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-amber-600">
                        {row.half}
                      </td>
                      <td className="py-3 px-3 text-center text-slate-600">{row.markedDays}</td>
                      <td className="py-3 pl-3 text-right">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold",
                            row.percent >= 75
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800",
                          )}
                        >
                          {row.percent}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </StudentSection>
    </div>
  );
}
