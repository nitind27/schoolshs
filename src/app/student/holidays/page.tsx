"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar, Sparkles } from "lucide-react";
import {
  useStudentData,
  StudentLoading,
  StudentError,
  StudentPageHeader,
  StudentSection,
  StudentEmptyState,
  StudentStatusPill,
} from "@/components/student-portal/student-portal-ui";
import { cn } from "@/lib/utils";

type HolidayItem = {
  id: string;
  date: string;
  name: string;
  nameGu: string | null;
  type: string;
  academicYear: string | null;
  description: string | null;
};

const TYPE_OPTIONS = [
  { key: "", label: "બધી રજાઓ / All" },
  { key: "public", label: "જાહેર રજા / Public" },
  { key: "festival", label: "તહેવાર / Festival" },
  { key: "school", label: "શાળા રજા / School" },
  { key: "vacation", label: "વેકેશન / Vacation" },
];

const GUJ_MONTHS = [
  "જાન્યુઆરી",
  "ફેબ્રુઆરી",
  "માર્ચ",
  "એપ્રિલ",
  "મે",
  "જૂન",
  "જુલાઈ",
  "ઓગસ્ટ",
  "સપ્ટેમ્બર",
  "ઓક્ટોબર",
  "નવેમ્બર",
  "ડિસેમ્બર",
];

const GUJ_DAYS = ["રવિવાર", "સોમવાર", "મંગળવાર", "બુધવાર", "ગુરુવાર", "શુક્રવાર", "શનિવાર"];

function typeLabel(t: string) {
  const lower = (t || "").toLowerCase();
  if (lower === "vacation") return "વેકેશન";
  if (lower === "festival") return "તહેવાર";
  if (lower === "school") return "શાળા રજા";
  return "જાહેર રજા";
}

function typeVariant(t: string): "info" | "warning" | "success" | "default" {
  const lower = (t || "").toLowerCase();
  if (lower === "vacation") return "warning";
  if (lower === "festival") return "success";
  if (lower === "school") return "default";
  return "info";
}

export default function StudentHolidaysPage() {
  const { loading: ctxLoading, error: ctxError } = useStudentData();
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const [year, setYear] = useState<number>(currentYear);
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [upcoming, setUpcoming] = useState<HolidayItem[]>([]);
  const [fetching, setFetching] = useState(true);
  const [fetchErr, setFetchErr] = useState("");

  useEffect(() => {
    const id = window.setTimeout(async () => {
      setFetching(true);
      setFetchErr("");
      try {
        const params = new URLSearchParams({ year: String(year) });
        if (typeFilter) params.set("type", typeFilter);
        const res = await fetch(`/api/student-portal/holidays?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) {
          setFetchErr(json.error || "રજાઓની યાદી લોડ થઈ શકી નથી");
        } else {
          setHolidays(json.holidays || []);
          setUpcoming(json.upcoming || []);
        }
      } catch {
        setFetchErr("નેટવર્ક ખામી: રજાઓ લોડ થઈ શકી નથી");
      } finally {
        setFetching(false);
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [year, typeFilter]);

  if (ctxLoading) return <StudentLoading />;
  if (ctxError) return <StudentError message={ctxError} />;

  const years = [currentYear - 1, currentYear, currentYear + 1];

  const groupedByMonth = new Map<number, HolidayItem[]>();
  for (const h of holidays) {
    const mNum = Number(h.date.slice(5, 7)) || 1;
    const list = groupedByMonth.get(mNum) || [];
    list.push(h);
    groupedByMonth.set(mNum, list);
  }

  return (
    <div className="space-y-6">
      <StudentPageHeader
        backHref="/student"
        backLabel="ડેશબોર્ડ / Dashboard"
        icon={Calendar}
        title="શાળાની રજાઓ / School Holidays"
        subtitle="વાર્ષિક જાહેર રજાઓ, તહેવારો અને શાળા વેકેશન કેલેન્ડર"
        action={
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-800 outline-none focus:border-teal-500"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                વર્ષ {y}
              </option>
            ))}
          </select>
        }
      />

      {fetchErr && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          {fetchErr}
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {TYPE_OPTIONS.map((opt) => (
          <button
            key={opt.key || "all"}
            type="button"
            onClick={() => setTypeFilter(opt.key)}
            className={cn(
              "rounded-full border px-4 py-1.5 text-xs font-bold transition",
              typeFilter === opt.key
                ? "border-teal-600 bg-teal-600 text-white shadow-xs"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Upcoming Highlight */}
      {upcoming.length > 0 && !typeFilter && (
        <StudentSection
          title="આગામી રજાઓ / Upcoming Holidays"
          description="આજ પછી આવતી નજીકની શાળા રજાઓ"
          icon={Sparkles}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {upcoming.map((h) => {
              const dt = new Date(`${h.date}T00:00:00`);
              const dayName = GUJ_DAYS[dt.getDay()] || "";
              return (
                <div
                  key={h.id}
                  className="flex items-center gap-3.5 rounded-2xl border border-teal-200/70 bg-gradient-to-br from-teal-50/80 to-white p-3.5"
                >
                  <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-teal-600 text-white shadow-xs">
                    <span className="text-[10px] font-bold uppercase">
                      {GUJ_MONTHS[dt.getMonth()]?.slice(0, 3) || ""}
                    </span>
                    <span className="text-lg font-extrabold leading-none">{dt.getDate()}</span>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-900">{h.nameGu || h.name}</p>
                    <p className="truncate text-xs text-slate-500">
                      {h.nameGu ? h.name : h.date} · {dayName}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </StudentSection>
      )}

      {/* Full Holiday Calendar List */}
      <StudentSection
        title={`${year} — સંપૂર્ણ રજા કેલેન્ડર (${holidays.length})`}
        icon={Calendar}
      >
        {fetching ? (
          <div className="py-10 text-center text-sm text-slate-500">રજાઓની યાદી લોડ થઈ રહી છે...</div>
        ) : holidays.length === 0 ? (
          <StudentEmptyState
            icon={Calendar}
            title="આ કેટેગરીમાં કોઈ રજા ઉપલબ્ધ નથી"
            description="બીજું વર્ષ અથવા ફિલ્ટર પસંદ કરીને જુઓ."
          />
        ) : (
          <div className="space-y-6">
            {Array.from(groupedByMonth.entries()).map(([mNum, items]) => (
              <div key={mNum}>
                <h3 className="mb-3 text-sm font-extrabold text-teal-800 uppercase tracking-wide">
                  {GUJ_MONTHS[mNum - 1] || `Month ${mNum}`} ({items.length})
                </h3>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {items.map((h) => {
                    const dt = new Date(`${h.date}T00:00:00`);
                    const dayName = GUJ_DAYS[dt.getDay()] || "";
                    return (
                      <div
                        key={h.id}
                        className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5"
                      >
                        <div className="flex items-start gap-3">
                          <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800">
                            <span className="text-base font-extrabold leading-none">
                              {dt.getDate()}
                            </span>
                            <span className="mt-0.5 text-[10px] font-semibold text-slate-500">
                              {dayName.slice(0, 3)}
                            </span>
                          </div>
                          <div>
                            <p className="font-bold text-slate-900">{h.nameGu || h.name}</p>
                            {h.nameGu && (
                              <p className="text-xs text-slate-500">{h.name}</p>
                            )}
                            <p className="mt-0.5 text-[11px] font-medium text-slate-400">
                              {h.date} · {dayName}
                            </p>
                            {h.description && (
                              <p className="mt-1 text-xs text-slate-600">{h.description}</p>
                            )}
                          </div>
                        </div>
                        <StudentStatusPill variant={typeVariant(h.type)}>
                          {typeLabel(h.type)}
                        </StudentStatusPill>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </StudentSection>
    </div>
  );
}
