"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  CreditCard,
  FileText,
  GraduationCap,
  Hash,
  Layers,
  Link2,
  Search,
  ShieldAlert,
  Sparkles,
  UserCheck,
  UserMinus,
  Users,
  X,
} from "lucide-react";

type QuickStudentRow = {
  id: string;
  grNumber?: string | null;
  rollNumber?: string | null;
  mobileNumber?: string | null;
  category?: string | null;
  gender?: string | null;
  status?: string | null;
  standard?: string | null;
  section?: string | null;
  photoPath?: string | null;
  firstName?: string | null;
  surname?: string | null;
  firstNameGu?: string | null;
  surnameGu?: string | null;
  schoolClass?: { name?: string | null; standard?: string | null; section?: string | null } | null;
};

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-slate-100 text-slate-700 border-slate-200" },
  ready: { label: "Ready", cls: "bg-sky-50 text-sky-800 border-sky-200" },
  pending: { label: "Pending", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  submitted: { label: "Submitted", cls: "bg-indigo-50 text-indigo-800 border-indigo-200" },
  approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  rejected: { label: "Rejected", cls: "bg-rose-50 text-rose-800 border-rose-200" },
};

function studentDisplayName(s: QuickStudentRow): string {
  const gu = [s.surnameGu, s.firstNameGu].filter(Boolean).join(" ").trim();
  const en = [s.surname, s.firstName].filter(Boolean).join(" ").trim();
  return gu || en || "વિદ્યાર્થી";
}

function studentInitials(s: QuickStudentRow): string {
  const a = (s.firstName || s.firstNameGu || "S").charAt(0).toUpperCase();
  const b = (s.surname || s.surnameGu || "").charAt(0).toUpperCase();
  return `${a}${b}` || "S";
}

export function GovStudentHub({
  total,
  byStatus,
  byCategory,
  byClass,
  byGender,
  withoutPhoto,
  scholarshipHref,
  onOpenClass,
  onOpenCategory,
}: {
  total: number;
  byStatus: Record<string, number>;
  byCategory: { category: string; count: number }[];
  byClass: { label: string; standard: string; section: string; count: number }[];
  byGender: { male: number; female: number; other: number; total: number };
  withoutPhoto: number;
  scholarshipHref: (status: string) => string;
  onOpenClass: (standard: string, section: string, label: string) => void;
  onOpenCategory: (category: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<QuickStudentRow[]>([]);
  const [resultTotal, setResultTotal] = useState(0);

  const trimmed = query.trim();
  const showDropdown = trimmed.length >= 2;

  useEffect(() => {
    if (trimmed.length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      fetch(
        `/api/students?search=${encodeURIComponent(trimmed)}&limit=6&includeDraft=1&lite=1`,
        { cache: "no-store" },
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (cancelled) return;
          setResults(Array.isArray(d?.students) ? d.students : []);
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

  const pipelineSteps = [
    {
      key: "draft",
      labelGu: "ડ્રાફ્ટ (Draft)",
      count: byStatus.draft || 0,
      bar: "bg-slate-400",
      card: "border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-300",
    },
    {
      key: "ready",
      labelGu: "તૈયાર (Ready)",
      count: byStatus.ready || 0,
      bar: "bg-sky-500",
      card: "border-sky-200 bg-sky-50/70 text-sky-900 hover:border-sky-300",
    },
    {
      key: "pending",
      labelGu: "પેન્ડિંગ (Pending)",
      count: byStatus.pending || 0,
      bar: "bg-amber-500",
      card: "border-amber-200 bg-amber-50/70 text-amber-900 hover:border-amber-300",
    },
    {
      key: "submitted",
      labelGu: "સબમિટ (Submitted)",
      count: byStatus.submitted || 0,
      bar: "bg-indigo-500",
      card: "border-indigo-200 bg-indigo-50/70 text-indigo-900 hover:border-indigo-300",
    },
    {
      key: "approved",
      labelGu: "મંજૂર (Approved)",
      count: byStatus.approved || 0,
      bar: "bg-emerald-600",
      card: "border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:border-emerald-300",
    },
  ];

  const genderTotal = Math.max(1, byGender.total || byGender.male + byGender.female + byGender.other);
  const boysPct = Math.round((byGender.male / genderTotal) * 100);
  const girlsPct = Math.round((byGender.female / genderTotal) * 100);

  const powerTools = [
    {
      href: "/students/roll-numbers",
      title: "રોલ નંબર જનરેટર",
      sub: "Auto Roll Numbers",
      icon: Hash,
      tone: "from-blue-500 to-indigo-600",
    },
    {
      href: "/students/board-records",
      title: "બોર્ડ SSC / HSC",
      sub: "Seat No & GSEB",
      icon: GraduationCap,
      tone: "from-violet-500 to-purple-600",
    },
    {
      href: "/students/scholarship-gaps",
      title: "સ્કોલરશિપ ગૅપ્સ",
      sub: "PEN · APAAR · Bank",
      icon: ShieldAlert,
      tone: "from-amber-500 to-orange-600",
    },
    {
      href: "/students/edit-links",
      title: "વાલી એડિટ લિંક્સ",
      sub: "Self-Update Portal",
      icon: Link2,
      tone: "from-teal-500 to-emerald-600",
    },
    {
      href: "/students/caste",
      title: "જાતિ માસ્ટર (Caste)",
      sub: "SEBC / SC / ST Map",
      icon: Layers,
      tone: "from-cyan-500 to-sky-600",
    },
    {
      href: "/students/inactive",
      title: "લૅફ્ટ / Inactive",
      sub: "Archived / LC Left",
      icon: UserMinus,
      tone: "from-rose-500 to-pink-600",
    },
  ];

  return (
    <div className="space-y-4">
      {/* 1. Instant Quick Student Finder */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-xl bg-[#0f294a] text-white flex items-center justify-center shrink-0">
              <Search className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                તુરંત વિદ્યાર્થી શોધો • Instant Student Finder
              </h3>
              <p className="text-xs text-slate-500">
                નામ, GR નંબર, રોલ નંબર કે મોબાઇલ લખીને સીધું Profile / LC / ID Card ખોલો
              </p>
            </div>
          </div>
          {withoutPhoto > 0 && (
            <Link
              href="/id-cards"
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
            >
              📷 {withoutPhoto} વિદ્યાર્થીના ફોટા બાકી
            </Link>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="વિદ્યાર્થીનું નામ, GR નંબર અથવા મોબાઇલ લખો... (ઓછામાં ઓછા ૨ અક્ષર)"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 focus:bg-white pl-10 pr-9 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0f294a]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Link
            href={trimmed ? `/students?search=${encodeURIComponent(trimmed)}` : "/students"}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0f294a] hover:bg-slate-800 text-white px-4 py-2.5 text-xs font-bold shrink-0 transition-colors"
          >
            બધા વિદ્યાર્થીઓ ખોલો
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {showDropdown && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 divide-y divide-slate-200 overflow-hidden">
            {searching ? (
              <div className="p-4 text-center text-xs font-semibold text-slate-500">
                વિદ્યાર્થીઓ શોધાઈ રહ્યા છે...
              </div>
            ) : results.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                &ldquo;{trimmed}&rdquo; માટે કોઈ વિદ્યાર્થી મળ્યો નથી.
              </div>
            ) : (
              <>
                {results.map((st) => {
                  const statusCfg = STATUS_BADGE[st.status || "draft"] || STATUS_BADGE.draft;
                  const clsLabel =
                    st.schoolClass?.name ||
                    (st.standard ? `ધો. ${st.standard}${st.section ? `-${st.section}` : ""}` : "No Class");
                  const photoUrl = st.photoPath?.trim()
                    ? `/api/uploads/${st.photoPath.trim().replace(/^[/\\]+/, "")}`
                    : null;
                  return (
                    <div
                      key={st.id}
                      className="px-3.5 py-2.5 bg-white hover:bg-slate-50/90 flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={photoUrl}
                            alt=""
                            className="h-9 w-9 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <span className="h-9 w-9 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-xs font-black flex items-center justify-center shrink-0">
                            {studentInitials(st)}
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link
                              href={`/students/${st.id}`}
                              className="text-xs sm:text-sm font-extrabold text-slate-900 hover:text-blue-700 truncate"
                            >
                              {studentDisplayName(st)}
                            </Link>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusCfg.cls}`}>
                              {statusCfg.label}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums truncate">
                            {clsLabel} • GR: {st.grNumber || "-"} • Roll: {st.rollNumber || "-"}
                            {st.mobileNumber ? ` • 📞 ${st.mobileNumber}` : ""}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Link
                          href={`/students/${st.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 text-[11px] font-bold text-blue-800"
                        >
                          <UserCheck className="h-3 w-3" />
                          Profile
                        </Link>
                        <Link
                          href={`/certificates/lc?studentId=${st.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 text-[11px] font-bold text-amber-800"
                        >
                          <FileText className="h-3 w-3" />
                          LC
                        </Link>
                        <Link
                          href={`/id-cards?studentId=${st.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 px-2.5 py-1 text-[11px] font-bold text-violet-800"
                        >
                          <CreditCard className="h-3 w-3" />
                          ID
                        </Link>
                      </div>
                    </div>
                  );
                })}
                {resultTotal > results.length && (
                  <div className="px-4 py-2 bg-slate-50 text-center">
                    <Link
                      href={`/students?search=${encodeURIComponent(trimmed)}`}
                      className="text-xs font-bold text-[#0f294a] hover:underline"
                    >
                      બધા {resultTotal} મેચિંગ વિદ્યાર્થીઓ જુઓ →
                    </Link>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>

      {/* 2. Scholarship Pipeline Funnel + Gender/Category Split */}
      <section className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-indigo-700" />
              <h3 className="text-sm font-black text-slate-900">
                સ્કોલરશિપ પાઇપલાઇન • Scholarship Funnel
              </h3>
            </div>
            <span className="text-[11px] font-bold text-slate-500 tabular-nums">
              કુલ {total.toLocaleString("en-IN")} વિદ્યાર્થી
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {pipelineSteps.map((step) => {
              const p = total > 0 ? Math.round((step.count / total) * 100) : 0;
              return (
                <Link
                  key={step.key}
                  href={scholarshipHref(step.key)}
                  className={`rounded-xl border ${step.card} p-2.5 transition-all hover:-translate-y-0.5 hover:shadow-xs`}
                >
                  <div className="text-[11px] font-bold truncate">{step.labelGu}</div>
                  <div className="mt-1 flex items-baseline justify-between tabular-nums">
                    <span className="text-lg font-black">{step.count.toLocaleString("en-IN")}</span>
                    <span className="text-[10px] font-bold opacity-75">{p}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-white/80 overflow-hidden">
                    <div className={`h-full rounded-full ${step.bar}`} style={{ width: `${Math.min(100, p)}%` }} />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-blue-700" />
              <h3 className="text-sm font-black text-slate-900">
                જેન્ડર અને કેટેગરી સારાંશ
              </h3>
            </div>
            <span className="text-[11px] font-bold text-slate-600 tabular-nums">
              Boys {boysPct}% • Girls {girlsPct}%
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-bold tabular-nums">
              <span className="text-blue-700">કુમાર: {byGender.male.toLocaleString("en-IN")}</span>
              <span className="text-pink-700">કન્યા: {byGender.female.toLocaleString("en-IN")}</span>
            </div>
            <div className="h-3 rounded-full bg-slate-100 overflow-hidden flex">
              <div className="h-full bg-blue-600 transition-all" style={{ width: `${boysPct}%` }} />
              <div className="h-full bg-pink-500 transition-all" style={{ width: `${girlsPct}%` }} />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {byCategory.slice(0, 6).map((c) => (
              <button
                key={c.category || "Unknown"}
                type="button"
                onClick={() => onOpenCategory(c.category || "Unknown")}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-800 tabular-nums transition-colors"
              >
                <span>{c.category || "Unknown"}</span>
                <span className="rounded-full bg-white px-1.5 py-0.2 text-[10px] font-black text-[#0f294a] border border-slate-200">
                  {c.count}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Class-Wise Quick Jump Grid */}
      {byClass.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              <h3 className="text-sm font-black text-slate-900">
                વર્ગ પ્રમાણે સીધી યાદી ખોલો • Quick Class Jump
              </h3>
            </div>
            <span className="text-[11px] text-slate-500">
              કોઈપણ વર્ગ પર ક્લિક કરી પ્રિન્ટ અને વિદ્યાર્થી વિગત જુઓ
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {byClass.map((cls) => (
              <button
                key={`${cls.standard}-${cls.section}-${cls.label}`}
                type="button"
                onClick={() => onOpenClass(cls.standard, cls.section, cls.label)}
                className="group inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-[#eff6ff] hover:border-blue-300 px-3 py-1.5 text-xs font-extrabold text-slate-800 transition-all hover:-translate-y-0.5 tabular-nums"
              >
                <span>{cls.label}</span>
                <span className="rounded-lg bg-white group-hover:bg-blue-600 group-hover:text-white border border-slate-200 group-hover:border-blue-600 px-2 py-0.5 text-[11px] font-black text-slate-700 transition-colors">
                  {cls.count}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 4. Student Power Tools Dock */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-amber-600" />
          <h3 className="text-sm font-black text-slate-900">
            વિદ્યાર્થી પાવર ટૂલ્સ • Student Utilities Dock
          </h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {powerTools.map((tool) => {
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
