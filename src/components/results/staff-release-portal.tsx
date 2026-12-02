"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Lock,
  LogOut,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { SongadhPragatiPatrakCard, type PragatiPatrakCardData } from "@/components/results/songadh-pragati-patrak";
import { AnnualResultCard, type ResultCardData } from "@/components/results/annual-result-card";
import { SongadhSecondaryAnnualCards } from "@/components/results/songadh-secondary-annual-card";
import {
  HigherSecondaryMidResultCards,
  type HigherSecondaryTermPrintData,
} from "@/components/results/higher-secondary-mid-result-card";
import type { ReleaseHeaderInfo } from "@/lib/results/load-release-dashboard";

type GenderBucket = { total: number; passed: number; failed: number; pending: number; passPercent: number };

type StudentRow = {
  studentId: string;
  nameEn: string;
  nameGu: string;
  rollNumber: string;
  grNumber: string;
  category: string;
  gender: "boys" | "girls" | "other";
  obtained: number;
  max: number;
  percentage: number | null;
  grade: string;
  rank: number | null;
  status: "pass" | "fail" | "pending";
  statusLabelGu: string;
  statusLabelEn: string;
  absentSubjects: number;
  subjects: Array<{
    code: string;
    nameEn: string;
    nameGu: string;
    maxMarks: number;
    obtained: number | null;
    grade: string;
    passed: boolean | null;
    isAbsent: boolean;
  }>;
  cardData: Record<string, unknown>;
};

type DashboardPayload = {
  header: ReleaseHeaderInfo;
  viewer: { id: string; name: string; role: string };
  renderMeta: {
    schoolCode: string;
    usePragatiPatrak: boolean;
    isSongadhSecondary: boolean;
    isHigherSecondaryTerm: boolean;
    hsTermPrintData: HigherSecondaryTermPrintData | null;
  };
  summary: {
    totalStudents: number;
    passed: number;
    failed: number;
    pending: number;
    absentStudents: number;
    passPercent: number;
    failPercent: number;
    avgPercent: number;
    highestPercent: number;
    topper: {
      studentId: string;
      nameEn: string;
      nameGu: string;
      percentage: number | null;
      obtained: number;
      max: number;
    } | null;
    boys: GenderBucket;
    girls: GenderBucket;
  };
  toppers: Array<{
    studentId: string;
    rank: number | null;
    nameEn: string;
    nameGu: string;
    rollNumber: string;
    obtained: number;
    max: number;
    percentage: number | null;
    grade: string;
    status: string;
  }>;
  byCategory: Array<{
    category: string;
    labelGu: string;
    total: number;
    passed: number;
    failed: number;
    pending: number;
    passPercent: number;
  }>;
  gradeDistribution: Array<{ grade: string; count: number; percent: number }>;
  subjectStats: Array<{
    code: string;
    nameEn: string;
    nameGu: string;
    maxMarks: number;
    appeared: number;
    passed: number;
    failed: number;
    passPercent: number;
    avgMarks: number;
    highest: number | null;
  }>;
  students: StudentRow[];
};

function ScaledCardStage({
  naturalWidthPx,
  children,
}: {
  naturalWidthPx: number;
  children: React.ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [scaledHeight, setScaledHeight] = useState<number | null>(null);

  useEffect(() => {
    const updateScale = () => {
      const hostW = hostRef.current?.clientWidth || naturalWidthPx;
      const nextScale = Math.min(1, Math.max(0.32, (hostW - 8) / naturalWidthPx));
      setScale(nextScale);
      const naturalH = innerRef.current?.scrollHeight || 0;
      if (naturalH > 0) setScaledHeight(Math.ceil(naturalH * nextScale) + 8);
    };
    updateScale();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateScale) : null;
    if (ro && hostRef.current) ro.observe(hostRef.current);
    if (ro && innerRef.current) ro.observe(innerRef.current);
    window.addEventListener("resize", updateScale);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updateScale);
    };
  }, [naturalWidthPx]);

  return (
    <div
      ref={hostRef}
      className="w-full overflow-x-hidden flex justify-center"
      style={{ height: scaledHeight ? `${scaledHeight}px` : "auto" }}
    >
      <div
        ref={innerRef}
        style={{
          width: `${naturalWidthPx}px`,
          transform: `scale(${scale})`,
          transformOrigin: "top center",
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function StaffReleasePortal({ token }: { token: string }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [header, setHeader] = useState<ReleaseHeaderInfo | null>(null);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);

  // Unlock form states
  const [email, setEmail] = useState("");
  const [useEmailSwitch, setUseEmailSwitch] = useState(false);
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockToken, setUnlockToken] = useState<string | null>(null);

  // Dashboard filters & student modal
  const [statusTab, setStatusTab] = useState<"all" | "pass" | "fail" | "pending">("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"rank" | "pct_desc" | "roll">("rank");
  const [activeStudentId, setActiveStudentId] = useState<string | null>(null);
  const [modalTab, setModalTab] = useState<"card" | "breakdown">("card");

  const fetchDashboard = useCallback(
    async (explicitUnlockToken?: string | null) => {
      const tok = explicitUnlockToken ?? unlockToken;
      const res = await fetch(
        `/api/results/release-link/public/${encodeURIComponent(token)}/data`,
        {
          cache: "no-store",
          ...(tok ? { headers: { "X-Release-Unlock-Token": tok } } : {}),
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Failed to load result dashboard");
      setDashboard(d as DashboardPayload);
    },
    [token, unlockToken],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/results/release-link/public/${encodeURIComponent(token)}`, {
          cache: "no-store",
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Invalid or expired result link");
        if (!active) return;
        setHeader(json.header as ReleaseHeaderInfo);
        if (json.unlocked) {
          const dRes = await fetch(
            `/api/results/release-link/public/${encodeURIComponent(token)}/data`,
            { cache: "no-store" },
          );
          const dJson = await dRes.json().catch(() => ({}));
          if (!dRes.ok) throw new Error(dJson.error || "Failed to load result dashboard");
          if (active) setDashboard(dJson as DashboardPayload);
        } else {
          setDashboard(null);
        }
      } catch (e: unknown) {
        if (active) setError(e instanceof Error ? e.message : "Failed to load link");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    setUnlocking(true);
    try {
      const needEmail = !header?.personalizedTeacher || useEmailSwitch;
      const res = await fetch(
        `/api/results/release-link/public/${encodeURIComponent(token)}/unlock`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(needEmail ? { email: email.trim() } : {}),
            password,
          }),
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUnlockError(d.error || "Verification failed");
        return;
      }
      const nextUnlockToken = typeof d.unlockToken === "string" ? d.unlockToken : null;
      if (nextUnlockToken) setUnlockToken(nextUnlockToken);
      setPassword("");
      await fetchDashboard(nextUnlockToken);
    } catch {
      setUnlockError("Network error while verifying password");
    } finally {
      setUnlocking(false);
    }
  };

  const handleLock = async () => {
    await fetch(`/api/results/release-link/public/${encodeURIComponent(token)}/unlock`, {
      method: "DELETE",
    }).catch(() => {});
    setDashboard(null);
    setActiveStudentId(null);
  };

  const filteredStudents = useMemo(() => {
    const rows = dashboard?.students || [];
    const q = search.trim().toLowerCase();
    const list = rows.filter((s) => {
      if (statusTab !== "all" && s.status !== statusTab) return false;
      if (!q) return true;
      return (
        s.nameEn.toLowerCase().includes(q) ||
        s.nameGu.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.grNumber.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === "pct_desc") {
        return (b.percentage ?? -1) - (a.percentage ?? -1) || b.obtained - a.obtained;
      }
      if (sortBy === "roll") {
        return a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true });
      }
      const ar = a.rank ?? 999999;
      const br = b.rank ?? 999999;
      if (ar !== br) return ar - br;
      return (b.percentage ?? -1) - (a.percentage ?? -1);
    });
  }, [dashboard?.students, statusTab, search, sortBy]);

  const activeIdx = useMemo(
    () => filteredStudents.findIndex((s) => s.studentId === activeStudentId),
    [filteredStudents, activeStudentId],
  );
  const activeStudent =
    (activeIdx >= 0 ? filteredStudents[activeIdx] : null) ||
    dashboard?.students.find((s) => s.studentId === activeStudentId) ||
    null;

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl px-6 py-8 shadow-sm text-center max-w-sm w-full">
          <div className="h-10 w-10 rounded-full border-4 border-teal-600 border-t-transparent animate-spin mx-auto" />
          <p className="mt-3 font-bold text-slate-900">પરિણામ લિંક તપાસી રહ્યા છીએ...</p>
          <p className="text-xs text-slate-500 mt-1">Loading Released Exam Result Portal</p>
        </div>
      </div>
    );
  }

  if (error || !header) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-rose-200 rounded-2xl p-6 shadow-md text-center">
          <XCircle className="h-12 w-12 text-rose-600 mx-auto" />
          <h1 className="mt-3 text-lg font-black text-slate-900">
            પરિણામ લિંક ઉપલબ્ધ નથી / Link Unavailable
          </h1>
          <p className="mt-2 text-sm text-slate-600">{error || "Invalid link"}</p>
        </div>
      </div>
    );
  }

  // ── Locked Screen: Require Teacher's Own App Password ──
  if (!dashboard) {
    const showPersonalized = Boolean(header.personalizedTeacher) && !useEmailSwitch;
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
          <div className="bg-gradient-to-r from-teal-700 via-emerald-700 to-teal-800 px-6 py-5 text-white">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo/school-logo.png"
                alt=""
                className="h-12 w-12 rounded-xl bg-white/95 p-1 object-contain shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-100 uppercase tracking-wider">
                  Staff App Verified Result • UDISE {header.school.code || "-"}
                </p>
                <h1 className="text-base font-extrabold leading-snug truncate">
                  {header.school.nameGu}
                </h1>
                <p className="text-xs text-emerald-100 truncate">{header.school.name}</p>
              </div>
            </div>
            <div className="mt-4 bg-white/15 backdrop-blur rounded-xl px-3.5 py-2.5 text-xs space-y-0.5">
              <div className="font-bold text-white flex items-center justify-between gap-2">
                <span>
                  {header.exam.standard ? `ધોરણ ${header.exam.standard}` : header.exam.name}
                  {header.exam.section ? ` (${header.exam.section})` : ""} •{" "}
                  {header.exam.academicYear}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-bold">
                  {header.exam.termLabelGu}
                </span>
              </div>
              <div className="text-emerald-100">{header.exam.termLabelEn}</div>
            </div>
          </div>

          <form onSubmit={handleUnlock} className="p-6 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-3">
              <ShieldCheck className="h-5 w-5 text-teal-700 shrink-0 mt-0.5" />
              <div className="text-xs text-teal-950 leading-relaxed">
                <p className="font-bold">તમારો એપ પાસવર્ડ દાખલ કરો</p>
                <p className="text-teal-800">
                  Enter your Teacher/Staff mobile app account password to view complete class results & cards.
                </p>
              </div>
            </div>

            {showPersonalized && header.personalizedTeacher ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500">
                    શિક્ષક એકાઉન્ટ / Staff Account
                  </p>
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {header.personalizedTeacher.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setUseEmailSwitch(true)}
                  className="text-xs font-semibold text-teal-700 hover:underline shrink-0"
                >
                  બદલો / Switch
                </button>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  એપ ઈમેલ આઈડી / Teacher App Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teacher@school.com"
                  className="w-full h-11 rounded-xl border border-slate-300 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                />
                {header.personalizedTeacher ? (
                  <button
                    type="button"
                    onClick={() => {
                      setUseEmailSwitch(false);
                      setEmail("");
                    }}
                    className="mt-1 text-xs font-semibold text-teal-700 hover:underline"
                  >
                    ← {header.personalizedTeacher.name} તરીકે ખોલો
                  </button>
                ) : null}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                એપ પાસવર્ડ / App Password
              </label>
              <div className="relative">
                <input
                  type={showPass ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoFocus
                  className="w-full h-11 rounded-xl border border-slate-300 pl-3.5 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {unlockError ? (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                {unlockError}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={unlocking}
              className="w-full h-11 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <Lock className="h-4 w-4" />
              {unlocking ? "ચકાસણી થઈ રહી છે..." : "પરિણામ ખોલો / Unlock Result"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ── Unlocked Full Bilingual Dashboard ──
  const { summary, toppers, byCategory, gradeDistribution, subjectStats, viewer, renderMeta } =
    dashboard;

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-14">
      {/* Top School + Exam Hero Banner */}
      <header className="bg-gradient-to-r from-slate-900 via-teal-900 to-emerald-900 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo/school-logo.png"
                alt=""
                className="h-14 w-14 rounded-2xl bg-white p-1.5 object-contain shrink-0 shadow"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-emerald-100 text-[11px] font-bold">
                    ✓ પ્રકાશિત પરિણામ • RELEASED RESULT
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-xs font-semibold">
                    UDISE: {header.school.code || "-"}
                  </span>
                </div>
                <h1 className="mt-1.5 text-lg sm:text-2xl font-black tracking-tight">
                  {header.school.nameGu}
                </h1>
                <p className="text-xs sm:text-sm text-emerald-100">
                  {header.school.name} • {header.exam.standard ? `ધોરણ ${header.exam.standard} / Std ${header.exam.standard}` : header.exam.name}
                  {header.exam.section ? ` (${header.exam.section})` : ""} •{" "}
                  {header.exam.termLabelGu} ({header.exam.termLabelEn}) • {header.exam.academicYear}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-xs flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-emerald-300" />
                <div>
                  <div className="font-bold leading-tight">{viewer.name}</div>
                  <div className="text-[10px] text-emerald-200 uppercase">{viewer.role}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLock}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-rose-600/80 border border-white/20 text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                લોક કરો / Lock
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 mt-6 space-y-6">
        {/* 6 Crisp Bilingual KPI Cards */}
        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-bold">કુલ વિદ્યાર્થી</span>
              <Users className="h-4 w-4 text-slate-600" />
            </div>
            <p className="text-[11px] text-slate-400">Total Students</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-slate-900">
              {summary.totalStudents}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
              કુમાર {summary.boys.total} • કન્યા {summary.girls.total}
            </p>
          </div>

          <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-4 shadow-sm">
            <div className="flex items-center justify-between text-emerald-700">
              <span className="text-xs font-bold">પાસ વિદ્યાર્થીઓ</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="text-[11px] text-emerald-600/90">Passed Students</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-emerald-800">
              {summary.passed}
            </p>
            <p className="text-[11px] font-bold text-emerald-700 mt-1 tabular-nums">
              પાસ ટકાવારી: {summary.passPercent}%
            </p>
          </div>

          <div className="bg-rose-50/70 rounded-2xl border border-rose-200 p-4 shadow-sm">
            <div className="flex items-center justify-between text-rose-700">
              <span className="text-xs font-bold">નાપાસ વિદ્યાર્થીઓ</span>
              <XCircle className="h-4 w-4 text-rose-600" />
            </div>
            <p className="text-[11px] text-rose-600/90">Failed Students</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-rose-800">
              {summary.failed}
            </p>
            <p className="text-[11px] font-bold text-rose-700 mt-1 tabular-nums">
              નાપાસ ટકા: {summary.failPercent}%
            </p>
          </div>

          <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4 shadow-sm">
            <div className="flex items-center justify-between text-amber-800">
              <span className="text-xs font-bold">બાકી / ગેરહાજર</span>
              <FileText className="h-4 w-4 text-amber-600" />
            </div>
            <p className="text-[11px] text-amber-700">Pending / Absent</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-amber-900">
              {summary.pending}
            </p>
            <p className="text-[11px] text-amber-800 mt-1 tabular-nums">
              વિષય AB: {summary.absentStudents} વિદ્યાર્થી
            </p>
          </div>

          <div className="bg-blue-50/70 rounded-2xl border border-blue-200 p-4 shadow-sm">
            <div className="flex items-center justify-between text-blue-800">
              <span className="text-xs font-bold">વર્ગ સરેરાશ</span>
              <TrendingUp className="h-4 w-4 text-blue-600" />
            </div>
            <p className="text-[11px] text-blue-700">Class Average %</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-blue-900">
              {summary.avgPercent}%
            </p>
            <p className="text-[11px] text-blue-700 mt-1">All Evaluated Students</p>
          </div>

          <div className="bg-violet-50/70 rounded-2xl border border-violet-200 p-4 shadow-sm">
            <div className="flex items-center justify-between text-violet-800">
              <span className="text-xs font-bold">વર્ગ પ્રથમ</span>
              <Award className="h-4 w-4 text-violet-600" />
            </div>
            <p className="text-[11px] text-violet-700">Highest Score</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-violet-900">
              {summary.highestPercent}%
            </p>
            <p className="text-[11px] font-semibold text-violet-800 mt-1 truncate">
              {summary.topper ? summary.topper.nameGu : "-"}
            </p>
          </div>
        </section>

        {/* Pass/Fail Meter + Grade Distribution + Boys/Girls + Toppers */}
        <section className="grid lg:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-teal-700" />
              <div>
                <h2 className="text-sm font-black text-slate-900">
                  પરિણામ સારાંશ • Result Ratio & Grades
                </h2>
                <p className="text-xs text-slate-500">Pass / Fail / Pending & Grade Distribution</p>
              </div>
            </div>

            <div>
              <div className="h-4 rounded-full overflow-hidden bg-slate-100 flex">
                {summary.totalStudents > 0 && (
                  <>
                    <div
                      className="bg-emerald-500 transition-all"
                      style={{ width: `${(summary.passed / summary.totalStudents) * 100}%` }}
                    />
                    <div
                      className="bg-rose-500 transition-all"
                      style={{ width: `${(summary.failed / summary.totalStudents) * 100}%` }}
                    />
                    <div
                      className="bg-amber-400 transition-all"
                      style={{ width: `${(summary.pending / summary.totalStudents) * 100}%` }}
                    />
                  </>
                )}
              </div>
              <div className="flex justify-between text-xs font-semibold mt-2 tabular-nums">
                <span className="text-emerald-700">● પાસ: {summary.passed} ({summary.passPercent}%)</span>
                <span className="text-rose-700">● નાપાસ: {summary.failed} ({summary.failPercent}%)</span>
                <span className="text-amber-700">● બાકી: {summary.pending}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded-xl bg-sky-50 border border-sky-200 p-3">
                <p className="text-xs font-bold text-sky-900">કુમાર / Boys ({summary.boys.total})</p>
                <p className="text-xs text-sky-800 mt-1 tabular-nums">
                  પાસ {summary.boys.passed} • નાપાસ {summary.boys.failed} •{" "}
                  <b>{summary.boys.passPercent}%</b>
                </p>
              </div>
              <div className="rounded-xl bg-pink-50 border border-pink-200 p-3">
                <p className="text-xs font-bold text-pink-900">કન્યા / Girls ({summary.girls.total})</p>
                <p className="text-xs text-pink-800 mt-1 tabular-nums">
                  પાસ {summary.girls.passed} • નાપાસ {summary.girls.failed} •{" "}
                  <b>{summary.girls.passPercent}%</b>
                </p>
              </div>
            </div>

            {gradeDistribution.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-xs font-bold text-slate-700">ગ્રેડ વિતરણ / Grade Counts</p>
                <div className="flex flex-wrap gap-1.5">
                  {gradeDistribution.map((g) => (
                    <span
                      key={g.grade}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-bold tabular-nums"
                    >
                      {g.grade}: {g.count} <span className="text-slate-500 font-normal">({g.percent}%)</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Category-wise Breakdown */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <GraduationCap className="h-5 w-5 text-indigo-700" />
              <div>
                <h2 className="text-sm font-black text-slate-900">
                  કેટેગરી મુજબ પરિણામ • Category Summary
                </h2>
                <p className="text-xs text-slate-500">General / OBC / SC / ST Pass-Fail Counts</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-slate-50 text-slate-600">
                    <th className="p-2 text-left">કેટેગરી / Category</th>
                    <th className="p-2 text-right">કુલ</th>
                    <th className="p-2 text-right text-emerald-700">પાસ</th>
                    <th className="p-2 text-right text-rose-700">નાપાસ</th>
                    <th className="p-2 text-right">પાસ %</th>
                  </tr>
                </thead>
                <tbody>
                  {byCategory.map((c) => (
                    <tr key={c.category} className="border-b last:border-0">
                      <td className="p-2">
                        <div className="font-bold text-slate-800">{c.labelGu}</div>
                        <div className="text-[10px] text-slate-400">{c.category}</div>
                      </td>
                      <td className="p-2 text-right font-bold tabular-nums">{c.total}</td>
                      <td className="p-2 text-right font-bold text-emerald-700 tabular-nums">{c.passed}</td>
                      <td className="p-2 text-right font-bold text-rose-700 tabular-nums">{c.failed}</td>
                      <td className="p-2 text-right font-bold tabular-nums">{c.passPercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Top 3 Rankers Spotlight */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="h-5 w-5 text-amber-500" />
              <div>
                <h2 className="text-sm font-black text-slate-900">
                  વર્ગના તેજસ્વી તારલા • Top Rankers
                </h2>
                <p className="text-xs text-slate-500">Click to inspect exact official Result Card</p>
              </div>
            </div>
            <div className="space-y-2.5">
              {toppers.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No evaluated results yet.</p>
              ) : (
                toppers.map((t, idx) => (
                  <button
                    key={t.studentId}
                    type="button"
                    onClick={() => {
                      setActiveStudentId(t.studentId);
                      setModalTab("card");
                    }}
                    className="w-full text-left rounded-xl border border-amber-200/80 bg-gradient-to-r from-amber-50/80 to-white px-3.5 py-2.5 hover:border-amber-400 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-8 w-8 rounded-full bg-amber-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                        #{t.rank ?? idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 truncate">{t.nameGu}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {t.nameEn} • Roll {t.rollNumber || "-"}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-sm font-black text-emerald-700">{t.percentage}%</div>
                      <div className="text-[10px] text-slate-500">
                        {t.obtained}/{t.max} ({t.grade || "-"})
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Subject-wise Performance Breakdown */}
        {subjectStats.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <BookOpen className="h-5 w-5 text-teal-700" />
              <div>
                <h2 className="text-sm font-black text-slate-900">
                  વિષયવાર પરિણામ વિશ્લેષણ • Subject-Wise Result Analytics
                </h2>
                <p className="text-xs text-slate-500">
                  Gujarati & English subject names with pass count, fail count, average and highest marks
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b text-slate-600">
                    <th className="p-2.5 text-left">વિષય / Subject</th>
                    <th className="p-2.5 text-right">કુલ ગુણ / Max</th>
                    <th className="p-2.5 text-right">ઉપસ્થિત</th>
                    <th className="p-2.5 text-right text-emerald-700">પાસ / Pass</th>
                    <th className="p-2.5 text-right text-rose-700">નાપાસ / Fail</th>
                    <th className="p-2.5 text-right">પાસ %</th>
                    <th className="p-2.5 text-right">સરેરાશ / Avg</th>
                    <th className="p-2.5 text-right">સર્વોચ્ચ / High</th>
                  </tr>
                </thead>
                <tbody>
                  {subjectStats.map((s) => (
                    <tr key={s.nameGu} className="border-b last:border-0 hover:bg-slate-50/70">
                      <td className="p-2.5">
                        <div className="font-bold text-slate-900">{s.nameGu}</div>
                        <div className="text-[11px] text-slate-500">{s.nameEn}</div>
                      </td>
                      <td className="p-2.5 text-right font-semibold tabular-nums">{s.maxMarks}</td>
                      <td className="p-2.5 text-right tabular-nums">{s.appeared}</td>
                      <td className="p-2.5 text-right font-bold text-emerald-700 tabular-nums">{s.passed}</td>
                      <td className="p-2.5 text-right font-bold text-rose-700 tabular-nums">{s.failed}</td>
                      <td className="p-2.5 text-right font-bold tabular-nums">
                        <span className={s.passPercent >= 75 ? "text-emerald-700" : s.passPercent >= 40 ? "text-amber-700" : "text-rose-700"}>
                          {s.passPercent}%
                        </span>
                      </td>
                      <td className="p-2.5 text-right tabular-nums">{s.avgMarks}</td>
                      <td className="p-2.5 text-right font-bold text-indigo-700 tabular-nums">
                        {s.highest ?? "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Complete Bilingual Student Directory */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-slate-900">
                  વિદ્યાર્થીવાર સંપૂર્ણ પરિણામ • Student Results Directory
                </h2>
                <p className="text-xs text-slate-500">
                  કોઈપણ વિદ્યાર્થી પર ક્લિક કરી અસલ પરિણામ કાર્ડ UI જુઓ • Tap any student to view exact result card
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "all", label: `બધા / All (${summary.totalStudents})` },
                    { id: "pass", label: `પાસ / Pass (${summary.passed})` },
                    { id: "fail", label: `નાપાસ / Fail (${summary.failed})` },
                    { id: "pending", label: `બાકી / Pending (${summary.pending})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusTab(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                      statusTab === tab.id
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="વિદ્યાર્થીનું નામ (ગુજરાતી / English), રોલ નંબર અથવા જી.આર. નંબર શોધો..."
                  className="w-full h-10 rounded-xl border border-slate-300 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="h-10 rounded-xl border border-slate-300 px-3 text-sm font-semibold bg-white"
              >
                <option value="rank">ક્રમ મુજબ / Sort by Rank</option>
                <option value="pct_desc">વધુ ટકા / Highest %</option>
                <option value="roll">રોલ નંબર / Roll Number</option>
              </select>
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {filteredStudents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                કોઈ વિદ્યાર્થી મળ્યા નથી / No matching students found.
              </div>
            ) : (
              filteredStudents.map((st) => (
                <div
                  key={st.studentId}
                  className="p-4 hover:bg-slate-50/80 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-xl bg-slate-900 text-white font-black text-xs flex items-center justify-center shrink-0 tabular-nums">
                      {st.rank ? `#${st.rank}` : "—"}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-black text-slate-900 text-sm sm:text-base">
                          {st.nameGu}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            st.status === "pass"
                              ? "bg-emerald-100 text-emerald-800"
                              : st.status === "fail"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {st.statusLabelGu} / {st.statusLabelEn}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {st.nameEn} • રોલ/Roll: <b>{st.rollNumber || "-"}</b> • જી.આર./GR:{" "}
                        <b>{st.grNumber || "-"}</b> • {st.category}
                      </p>

                      {st.subjects.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {st.subjects.map((sub) => (
                            <span
                              key={sub.code + sub.nameGu}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border tabular-nums ${
                                sub.isAbsent
                                  ? "bg-amber-50 border-amber-200 text-amber-800"
                                  : sub.passed === false
                                    ? "bg-rose-50 border-rose-200 text-rose-700"
                                    : sub.passed === true
                                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                      : "bg-slate-50 border-slate-200 text-slate-500"
                              }`}
                            >
                              {sub.nameGu}:{" "}
                              {sub.isAbsent ? "AB" : sub.obtained != null ? sub.obtained : "—"}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between lg:justify-end gap-4 shrink-0 border-t lg:border-t-0 pt-2.5 lg:pt-0">
                    <div className="text-left lg:text-right tabular-nums">
                      <div className="text-sm font-black text-slate-900">
                        {st.obtained} / {st.max}{" "}
                        <span className="text-teal-700">
                          ({st.percentage != null ? `${st.percentage}%` : "—"})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        ગ્રેડ/Grade: <b>{st.grade || "—"}</b> • ક્રમ/Rank:{" "}
                        <b>{st.rank ?? "—"}</b>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveStudentId(st.studentId);
                        setModalTab("card");
                      }}
                      className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shrink-0"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      પરિણામ કાર્ડ જુઓ
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>

      {/* Official Result Card Modal (Exact Same School Card UI + Detailed Table) */}
      {activeStudent && (
        <div className="fixed inset-0 z-50 h-dvh max-h-dvh overflow-hidden bg-slate-950/75 backdrop-blur-sm flex flex-col">
          <div className="shrink-0 bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-black text-sm sm:text-base text-slate-900 truncate">
                {activeStudent.nameGu}{" "}
                <span className="text-xs font-semibold text-slate-500">
                  ({activeStudent.nameEn})
                </span>
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                Roll: {activeStudent.rollNumber || "-"} • GR: {activeStudent.grNumber || "-"} •{" "}
                {activeStudent.percentage != null ? `${activeStudent.percentage}%` : "—"} •{" "}
                {activeStudent.statusLabelGu} / {activeStudent.statusLabelEn}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setModalTab("card")}
                  className={`px-2.5 py-1 rounded-md ${
                    modalTab === "card" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
                  }`}
                >
                  અસલ કાર્ડ UI / Official Card
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab("breakdown")}
                  className={`px-2.5 py-1 rounded-md ${
                    modalTab === "breakdown" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
                  }`}
                >
                  વિષય વિગત / Table
                </button>
              </div>

              <button
                type="button"
                disabled={activeIdx <= 0}
                onClick={() => {
                  if (activeIdx > 0) setActiveStudentId(filteredStudents[activeIdx - 1]!.studentId);
                }}
                className="p-2 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
                aria-label="Previous student"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={activeIdx < 0 || activeIdx >= filteredStudents.length - 1}
                onClick={() => {
                  if (activeIdx >= 0 && activeIdx < filteredStudents.length - 1) {
                    setActiveStudentId(filteredStudents[activeIdx + 1]!.studentId);
                  }
                }}
                className="p-2 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
                aria-label="Next student"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setActiveStudentId(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center gap-1"
              >
                <X className="h-4 w-4" /> બંધ / Close
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 sm:p-6">
            {modalTab === "card" ? (
              <div className="max-w-4xl mx-auto">
                {renderMeta.usePragatiPatrak ? (
                  <ScaledCardStage naturalWidthPx={794}>
                    <SongadhPragatiPatrakCard
                      data={activeStudent.cardData as unknown as PragatiPatrakCardData}
                    />
                  </ScaledCardStage>
                ) : renderMeta.isSongadhSecondary ? (
                  <ScaledCardStage naturalWidthPx={794}>
                    <SongadhSecondaryAnnualCards
                      cards={[activeStudent.cardData as unknown as ResultCardData]}
                      orientation="portrait"
                    />
                  </ScaledCardStage>
                ) : renderMeta.isHigherSecondaryTerm && renderMeta.hsTermPrintData ? (
                  <ScaledCardStage naturalWidthPx={794}>
                    <HigherSecondaryMidResultCards
                      data={{
                        ...renderMeta.hsTermPrintData,
                        students: renderMeta.hsTermPrintData.students.filter(
                          (s) => s.studentId === activeStudent.studentId,
                        ),
                      }}
                      orientation="portrait"
                    />
                  </ScaledCardStage>
                ) : (
                  <ScaledCardStage naturalWidthPx={680}>
                    <AnnualResultCard
                      data={activeStudent.cardData as unknown as ResultCardData}
                    />
                  </ScaledCardStage>
                )}
              </div>
            ) : (
              <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
                <div className="bg-slate-900 text-white px-5 py-4 flex flex-wrap justify-between gap-2">
                  <div>
                    <h3 className="text-base font-black">{activeStudent.nameGu}</h3>
                    <p className="text-xs text-slate-300">{activeStudent.nameEn}</p>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="text-lg font-black text-emerald-300">
                      {activeStudent.percentage != null ? `${activeStudent.percentage}%` : "—"}
                    </div>
                    <div className="text-xs text-slate-300">
                      Rank #{activeStudent.rank ?? "—"} • Grade {activeStudent.grade || "—"}
                    </div>
                  </div>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b text-slate-600 text-xs">
                      <th className="p-3 text-left">વિષય / Subject</th>
                      <th className="p-3 text-right">કુલ ગુણ / Max</th>
                      <th className="p-3 text-right">મેળવેલ / Obtained</th>
                      <th className="p-3 text-center">ગ્રેડ / Grade</th>
                      <th className="p-3 text-center">પરિણામ / Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeStudent.subjects.map((sub) => (
                      <tr key={sub.code + sub.nameGu} className="border-b last:border-0">
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{sub.nameGu}</div>
                          <div className="text-xs text-slate-500">{sub.nameEn}</div>
                        </td>
                        <td className="p-3 text-right tabular-nums">{sub.maxMarks}</td>
                        <td className="p-3 text-right font-bold tabular-nums">
                          {sub.isAbsent ? "AB" : sub.obtained ?? "—"}
                        </td>
                        <td className="p-3 text-center font-bold">{sub.grade || "—"}</td>
                        <td className="p-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                              sub.isAbsent
                                ? "bg-amber-100 text-amber-800"
                                : sub.passed === true
                                  ? "bg-emerald-100 text-emerald-800"
                                  : sub.passed === false
                                    ? "bg-rose-100 text-rose-800"
                                    : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {sub.isAbsent
                              ? "ગેરહાજર / AB"
                              : sub.passed === true
                                ? "પાસ / PASS"
                                : sub.passed === false
                                  ? "નાપાસ / FAIL"
                                  : "બાકી"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-black">
                      <td className="p-3">કુલ / TOTAL</td>
                      <td className="p-3 text-right tabular-nums">{activeStudent.max}</td>
                      <td className="p-3 text-right tabular-nums">{activeStudent.obtained}</td>
                      <td className="p-3 text-center">{activeStudent.grade || "—"}</td>
                      <td className="p-3 text-center">
                        {activeStudent.statusLabelGu} / {activeStudent.statusLabelEn}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
