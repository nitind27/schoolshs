"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Clock, UserCheck, BookOpen, Coffee, DoorOpen } from "lucide-react";
import {
  useStudentData,
  StudentLoading,
  StudentError,
  StudentPageHeader,
  StudentSection,
  StudentEmptyState,
  StudentStatusPill,
} from "@/components/student-portal/student-portal-ui";
import {
  formatTime12h,
  subjectColors,
  type DayScheduleConfig,
  type TimetableCell,
} from "@/lib/timetable";
import { cn } from "@/lib/utils";

type StudentTimetableResponse = {
  schoolName?: string;
  academicYear: string;
  released: boolean;
  classInfo: {
    id: string | null;
    name: string;
    standard: string;
    section: string;
    stream: string;
    classTeacherName: string | null;
    classTeacherDesignation: string | null;
  };
  days: DayScheduleConfig[];
  entries: TimetableCell[];
  message?: string;
};

export default function StudentTimetablePage() {
  const { loading: ctxLoading, error: ctxError } = useStudentData();
  const [data, setData] = useState<StudentTimetableResponse | null>(null);
  const [fetching, setFetching] = useState(true);
  const [fetchErr, setFetchErr] = useState("");
  const [viewMode, setViewMode] = useState<"day" | "week">("day");

  const defaultDay = useMemo(() => {
    const jsDay = new Date().getDay(); // 0=Sun..6=Sat
    return jsDay >= 1 && jsDay <= 6 ? jsDay : 1;
  }, []);
  const [selectedDay, setSelectedDay] = useState<number>(defaultDay);

  useEffect(() => {
    const id = window.setTimeout(async () => {
      setFetching(true);
      setFetchErr("");
      try {
        const res = await fetch("/api/student-portal/timetable", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) {
          setFetchErr(json.error || "ટાઈમટેબલ લોડ થઈ શક્યું નથી");
        } else {
          setData(json);
          if (json.days?.length && !json.days.some((d: DayScheduleConfig) => d.dayOfWeek === defaultDay)) {
            setSelectedDay(json.days[0].dayOfWeek);
          }
        }
      } catch {
        setFetchErr("નેટવર્ક ખામી: ટાઈમટેબલ લોડ થઈ શક્યું નથી");
      } finally {
        setFetching(false);
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [defaultDay]);

  if (ctxLoading) return <StudentLoading />;
  if (ctxError) return <StudentError message={ctxError} />;

  const cellMap = new Map<string, TimetableCell>();
  for (const e of data?.entries || []) {
    cellMap.set(`${e.dayOfWeek}:${e.periodIndex}`, e);
  }

  const activeDayConfig =
    data?.days?.find((d) => d.dayOfWeek === selectedDay) || data?.days?.[0] || null;
  const maxPeriods = Math.max(0, ...(data?.days?.map((d) => d.periods.length) || [0]));

  return (
    <div className="space-y-6">
      <StudentPageHeader
        backHref="/student"
        backLabel="ડેશબોર્ડ / Dashboard"
        icon={CalendarDays}
        title="વર્ગનું ટાઈમટેબલ / Class Timetable"
        subtitle={
          data
            ? `${data.classInfo.name} · શૈક્ષણિક વર્ષ ${data.academicYear}${
                data.classInfo.classTeacherName
                  ? ` · વર્ગ શિક્ષક: ${data.classInfo.classTeacherName}`
                  : ""
              }`
            : "તમારા વર્ગનું સાપ્તાહિક સમયપત્રક અને વિષયવાર શિક્ષકની વિગત"
        }
        action={
          data?.released ? (
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
              <button
                type="button"
                onClick={() => setViewMode("day")}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-bold transition",
                  viewMode === "day"
                    ? "bg-teal-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-50",
                )}
              >
                દિવસ મુજબ / Day
              </button>
              <button
                type="button"
                onClick={() => setViewMode("week")}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-bold transition",
                  viewMode === "week"
                    ? "bg-teal-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-50",
                )}
              >
                આખું અઠવાડિયું / Week
              </button>
            </div>
          ) : null
        }
      />

      {fetchErr && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          {fetchErr}
        </div>
      )}

      {/* Class Summary Strip */}
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200/80 bg-gradient-to-r from-teal-50/90 via-white to-sky-50/70 px-5 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <BookOpen className="h-4 w-4 text-teal-600" />
              <span>{data.classInfo.name}</span>
            </div>
            {data.classInfo.classTeacherName && (
              <div className="flex items-center gap-2 text-sm text-slate-700">
                <UserCheck className="h-4 w-4 text-indigo-600" />
                <span>
                  વર્ગ શિક્ષક: <strong>{data.classInfo.classTeacherName}</strong>
                  {data.classInfo.classTeacherDesignation
                    ? ` (${data.classInfo.classTeacherDesignation})`
                    : ""}
                </span>
              </div>
            )}
          </div>
          <StudentStatusPill variant={data.released ? "success" : "muted"}>
            {data.released ? "પ્રકાશિત / Published" : "હજી પ્રકાશિત નથી / Not Released"}
          </StudentStatusPill>
        </div>
      )}

      {fetching ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          ટાઈમટેબલ લોડ થઈ રહ્યું છે...
        </div>
      ) : !data?.released || !data?.days?.length ? (
        <StudentSection title="વર્ગ સમયપત્રક" icon={CalendarDays}>
          <StudentEmptyState
            icon={CalendarDays}
            title="ટાઈમટેબલ હજી પ્રકાશિત થયું નથી"
            description="શાળા એડમિન તરફથી તમારા વર્ગનું સમયપત્રક પ્રકાશિત થશે એટલે અહીં તમામ તાસ, સમય અને વિષય શિક્ષકના નામ દેખાશે."
          />
        </StudentSection>
      ) : viewMode === "day" ? (
        <StudentSection
          title={
            activeDayConfig
              ? `${activeDayConfig.labelGu} (${activeDayConfig.labelEn}) — તાસ સમયપત્રક`
              : "દૈનિક ટાઈમટેબલ"
          }
          description={
            activeDayConfig
              ? `શાળા સમય: ${formatTime12h(activeDayConfig.start)} થી ${formatTime12h(activeDayConfig.end)}`
              : undefined
          }
          icon={Clock}
          action={
            <div className="flex flex-wrap gap-1.5">
              {data.days.map((d) => (
                <button
                  key={d.dayOfWeek}
                  type="button"
                  onClick={() => setSelectedDay(d.dayOfWeek)}
                  className={cn(
                    "rounded-xl px-3 py-1.5 text-xs font-bold transition border",
                    selectedDay === d.dayOfWeek
                      ? "border-teal-600 bg-teal-600 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                  )}
                >
                  {d.labelGu}
                </button>
              ))}
            </div>
          }
        >
          {activeDayConfig && (
            <div className="space-y-3">
              {activeDayConfig.periods.map((period) => {
                const cell = cellMap.get(`${activeDayConfig.dayOfWeek}:${period.index}`);
                const colors = cell?.subject ? subjectColors(cell.subject) : null;
                const breakAfter = activeDayConfig.breaks?.find(
                  (b) => b.afterPeriod === period.index,
                );

                return (
                  <div key={period.index} className="space-y-2.5">
                    <div
                      className={cn(
                        "flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between",
                        colors ? `${colors.bg} ${colors.border}` : "border-slate-200 bg-slate-50/70",
                      )}
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-white/90 border border-slate-200/80 shadow-2xs">
                          <span className="text-[10px] font-bold uppercase text-slate-400">તાસ</span>
                          <span className="text-sm font-extrabold text-slate-900">
                            {period.index}
                          </span>
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3
                              className={cn(
                                "text-base font-extrabold",
                                colors ? colors.text : "text-slate-600",
                              )}
                            >
                              {cell?.subject || "વિષય નિર્ધારિત નથી / Free"}
                            </h3>
                            {cell?.room && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-slate-600 border border-slate-200">
                                <DoorOpen className="h-3 w-3" />
                                {cell.room}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs font-medium text-slate-600">
                            {cell?.teacherName
                              ? `શિક્ષક: ${cell.teacherName}`
                              : "શિક્ષકની વિગત ઉપલબ્ધ નથી"}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 rounded-xl bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-700 border border-slate-200/80 self-start sm:self-auto">
                        <Clock className="h-3.5 w-3.5 text-teal-600" />
                        {formatTime12h(period.start)} – {formatTime12h(period.end)}
                      </div>
                    </div>

                    {breakAfter && (
                      <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-4 py-2 text-xs font-bold text-amber-800">
                        <Coffee className="h-3.5 w-3.5" />
                        <span>
                          {breakAfter.label || "વિરામ / Break"} · {formatTime12h(breakAfter.start)} –{" "}
                          {formatTime12h(breakAfter.end)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </StudentSection>
      ) : (
        <StudentSection
          title="સંપૂર્ણ અઠવાડિયાનું ટાઈમટેબલ / Weekly Grid"
          description="સોમવાર થી શનિવાર તમામ તાસ અને શિક્ષકની વિગત"
          icon={CalendarDays}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="p-3 font-bold">તાસ / Period</th>
                  {data.days.map((d) => (
                    <th key={d.dayOfWeek} className="p-3 font-bold">
                      {d.labelGu} <span className="text-slate-400">({d.short})</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {Array.from({ length: maxPeriods }, (_, pIdx) => {
                  const periodNum = pIdx + 1;
                  const samplePeriod = data.days[0]?.periods?.find((p) => p.index === periodNum);
                  return (
                    <tr key={periodNum} className="align-top">
                      <td className="p-3 font-bold text-slate-700 whitespace-nowrap bg-slate-50/60">
                        <div>તાસ {periodNum}</div>
                        {samplePeriod && (
                          <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                            {formatTime12h(samplePeriod.start)} – {formatTime12h(samplePeriod.end)}
                          </div>
                        )}
                      </td>
                      {data.days.map((d) => {
                        const cell = cellMap.get(`${d.dayOfWeek}:${periodNum}`);
                        const hasPeriod = d.periods.some((p) => p.index === periodNum);
                        if (!hasPeriod) {
                          return (
                            <td key={d.dayOfWeek} className="p-2.5 text-center text-slate-300">
                              —
                            </td>
                          );
                        }
                        const colors = cell?.subject ? subjectColors(cell.subject) : null;
                        return (
                          <td key={d.dayOfWeek} className="p-2">
                            {cell?.subject ? (
                              <div
                                className={cn(
                                  "rounded-xl border p-2.5",
                                  colors ? `${colors.bg} ${colors.border}` : "bg-slate-50 border-slate-200",
                                )}
                              >
                                <p className={cn("font-bold", colors ? colors.text : "text-slate-800")}>
                                  {cell.subject}
                                </p>
                                {cell.teacherName && (
                                  <p className="mt-0.5 text-[11px] text-slate-600 truncate">
                                    {cell.teacherName}
                                  </p>
                                )}
                                {cell.room && (
                                  <p className="mt-0.5 text-[10px] font-semibold text-slate-500">
                                    રૂમ: {cell.room}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <div className="rounded-xl border border-dashed border-slate-200 p-2.5 text-center text-slate-400">
                                —
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </StudentSection>
      )}
    </div>
  );
}
