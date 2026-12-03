"use client";

import { useEffect, useState } from "react";
import { Trophy, Calendar, MapPin, Award, Sparkles } from "lucide-react";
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

type ActivityItem = {
  id: string;
  title: string;
  titleGu: string | null;
  type: string;
  date: string;
  academicYear: string;
  venue: string | null;
  description: string | null;
  participantCount: number;
  isParticipant: boolean;
  myNote: string | null;
};

type MyParticipation = {
  id: string;
  activityId: string;
  title: string;
  titleGu: string | null;
  type: string;
  date: string;
  academicYear: string;
  venue: string | null;
  description: string | null;
  note: string | null;
};

const ACTIVITY_TYPE_META: Record<string, { label: string; gu: string }> = {
  all: { label: "બધી પ્રવૃત્તિઓ / All", gu: "બધી" },
  sports: { label: "રમતગમત / Sports", gu: "રમતગમત" },
  cultural: { label: "સાંસ્કૃતિક / Cultural", gu: "સાંસ્કૃતિક" },
  competition: { label: "સ્પર્ધા / Competition", gu: "સ્પર્ધા" },
  trip: { label: "પ્રવાસ / Educational Trip", gu: "પ્રવાસ" },
  party: { label: "ઉજવણી / Celebration", gu: "ઉજવણી" },
  other: { label: "અન્ય / Other", gu: "અન્ય" },
};

export default function StudentActivitiesPage() {
  const { loading: ctxLoading, error: ctxError } = useStudentData();
  const [typeFilter, setTypeFilter] = useState("all");
  const [myParticipations, setMyParticipations] = useState<MyParticipation[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    const id = window.setTimeout(async () => {
      setFetching(true);
      try {
        const sp = new URLSearchParams();
        if (typeFilter !== "all") sp.set("type", typeFilter);
        const res = await fetch(`/api/student-portal/activities?${sp.toString()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const json = await res.json();
          setMyParticipations(json.myParticipations || []);
          setActivities(json.activities || []);
        }
      } finally {
        setFetching(false);
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [typeFilter]);

  if (ctxLoading) return <StudentLoading />;
  if (ctxError) return <StudentError message={ctxError} />;

  return (
    <div className="space-y-6 max-w-5xl pb-10">
      <StudentPageHeader
        backHref="/student"
        backLabel="ડેશબોર્ડ / Dashboard"
        icon={Trophy}
        title="શાળા પ્રવૃત્તિઓ & સિદ્ધિઓ / Activities"
        subtitle="રમતગમત, સાંસ્કૃતિક કાર્યક્રમો, સ્પર્ધાઓ અને તમારી ભાગીદારીની નોંધ"
      />

      {/* My Participations Highlight */}
      {myParticipations.length > 0 && (
        <StudentSection
          title={`મારી ભાગીદારી & સિદ્ધિઓ (${myParticipations.length})`}
          description="જે પ્રવૃત્તિઓ કે સ્પર્ધાઓમાં તમારું નામ નોંધાયેલ છે"
          icon={Award}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {myParticipations.map((p) => (
              <div
                key={p.id}
                className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/80 via-white to-teal-50/40 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-amber-600 shrink-0" />
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                      {ACTIVITY_TYPE_META[p.type]?.gu || p.type}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-slate-500">{p.date}</span>
                </div>
                <h3 className="mt-2 font-extrabold text-slate-900">{p.titleGu || p.title}</h3>
                {p.titleGu && <p className="text-xs text-slate-500">{p.title}</p>}
                {p.venue && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
                    <MapPin className="h-3.5 w-3.5 text-teal-600" />
                    {p.venue}
                  </p>
                )}
                {p.note && (
                  <p className="mt-2 rounded-xl bg-white/90 px-3 py-1.5 text-xs font-semibold text-teal-900 border border-teal-100">
                    નોંધ / સિદ્ધિ: {p.note}
                  </p>
                )}
              </div>
            ))}
          </div>
        </StudentSection>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {Object.entries(ACTIVITY_TYPE_META).map(([key, meta]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTypeFilter(key)}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-xs font-bold transition",
              typeFilter === key
                ? "border-teal-600 bg-teal-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
            )}
          >
            {meta.label}
          </button>
        ))}
      </div>

      {/* Released School Activities */}
      <StudentSection
        title={`શાળાની પ્રવૃત્તિઓ (${activities.length})`}
        icon={Trophy}
      >
        {fetching ? (
          <div className="py-10 text-center text-sm text-slate-500">પ્રવૃત્તિઓ લોડ થઈ રહી છે...</div>
        ) : activities.length === 0 ? (
          <StudentEmptyState
            icon={Trophy}
            title="કોઈ પ્રવૃત્તિ ઉપલબ્ધ નથી"
            description="જ્યારે શાળા તરફથી પ્રવૃત્તિઓ પ્રકાશિત કરવામાં આવશે ત્યારે અહીં દેખાશે."
          />
        ) : (
          <div className="space-y-3">
            {activities.map((a) => (
              <div
                key={a.id}
                className={cn(
                  "rounded-2xl border p-4",
                  a.isParticipant
                    ? "border-teal-300 bg-teal-50/40"
                    : "border-slate-200 bg-white",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StudentStatusPill variant="info">
                      {ACTIVITY_TYPE_META[a.type]?.gu || a.type}
                    </StudentStatusPill>
                    {a.isParticipant && (
                      <StudentStatusPill variant="success">તમે ભાગ લીધેલ છે</StudentStatusPill>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                    <Calendar className="h-3.5 w-3.5" />
                    {a.date}
                  </span>
                </div>

                <h3 className="mt-2 text-base font-extrabold text-slate-900">
                  {a.titleGu || a.title}
                </h3>
                {a.titleGu && <p className="text-xs text-slate-500">{a.title}</p>}
                {a.description && (
                  <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">{a.description}</p>
                )}

                <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                  {a.venue && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-teal-600" />
                      સ્થળ: {a.venue}
                    </span>
                  )}
                  <span>ભાગીદારો: {a.participantCount}</span>
                  {a.myNote && (
                    <span className="font-bold text-teal-800">તમારી નોંધ: {a.myNote}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </StudentSection>
    </div>
  );
}
