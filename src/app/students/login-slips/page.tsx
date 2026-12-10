"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Printer,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { PageLoader, Spinner } from "@/components/ui/loader";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type ClassOption = {
  id: string;
  name: string;
  standard: string;
  section: string;
  academicYear: string;
  _count?: { students?: number };
};

type SlipStudent = {
  studentId: string;
  name: string;
  rollNumber: string;
  grNumber: string;
  dateOfBirth: string;
  hasGrNumber: boolean;
  hasAccount: boolean;
  isActivated: boolean;
  mustChangePassword: boolean;
  isLegacyTemp: boolean;
  pin: string | null;
  studentPassword?: string | null;
  passwordChangedAt?: string | null;
  lastLoginAt: string | null;
};

type SlipSummary = {
  total: number;
  activated: number;
  pinReady: number;
  needsPin: number;
};

const LIVE_ORIGIN = "https://school.codeatinfotech.com";

export default function StudentLoginSlipsPage() {
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [classId, setClassId] = useState("");
  const [school, setSchool] = useState<{ name: string; code: string } | null>(null);
  const [selectedClass, setSelectedClass] = useState<ClassOption | null>(null);
  const [students, setStudents] = useState<SlipStudent[]>([]);
  const [summary, setSummary] = useState<SlipSummary | null>(null);
  const [canViewStudentPassword, setCanViewStudentPassword] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [printTargets, setPrintTargets] = useState<SlipStudent[]>([]);

  const [loadingClasses, setLoadingClasses] = useState(true);
  const [loadingClassData, setLoadingClassData] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pin_ready" | "activated" | "needs_pin">("all");

  const buildQrs = useCallback(
    async (rows: SlipStudent[], schoolCode: string) => {
      const origin =
        typeof window !== "undefined" && !/localhost|127\.0\.0\.1/i.test(window.location.hostname)
          ? window.location.origin
          : LIVE_ORIGIN;
      const entries = await Promise.all(
        rows
          .filter((r) => Boolean(r.pin && r.grNumber))
          .map(async (r) => {
            const url = `${origin}/login?portal=student&schoolCode=${encodeURIComponent(schoolCode)}&gr=${encodeURIComponent(r.grNumber)}`;
            const dataUrl = await QRCode.toDataURL(url, {
              width: 140,
              margin: 1,
              color: { dark: "#0f294a", light: "#ffffff" },
            });
            return [r.studentId, dataUrl] as const;
          }),
      );
      setQrMap(Object.fromEntries(entries));
    },
    [],
  );

  const loadClass = useCallback(
    async (targetClassId: string) => {
      if (!targetClassId) {
        setStudents([]);
        setSummary(null);
        setSelectedClass(null);
        return;
      }
      setLoadingClassData(true);
      try {
        const res = await fetch(
          `/api/students/login-slips?classId=${encodeURIComponent(targetClassId)}`,
          { cache: "no-store" },
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load");
        setSchool(data.school || null);
        setSelectedClass(data.schoolClass || null);
        setCanViewStudentPassword(Boolean(data.canViewStudentPassword));
        setRevealedIds({});
        setStudents(data.students || []);
        setSummary(data.summary || null);
        if (data.school?.code) {
          void buildQrs(data.students || [], data.school.code);
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "ડેટા લોડ કરવામાં ભૂલ થઈ");
      } finally {
        setLoadingClassData(false);
      }
    },
    [buildQrs],
  );

  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(() => {
      fetch("/api/students/login-slips", { cache: "no-store" })
        .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
        .then(({ ok, d }) => {
          if (!alive) return;
          if (!ok) throw new Error(d.error || "Failed");
          const list: ClassOption[] = d.classes || [];
          setClasses(list);
          if (list.length === 1) {
            setClassId(list[0]!.id);
            void loadClass(list[0]!.id);
          }
        })
        .catch(() => {
          if (alive) toast.error("વર્ગ યાદી લોડ કરવામાં ભૂલ થઈ");
        })
        .finally(() => {
          if (alive) setLoadingClasses(false);
        });
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [loadClass]);

  const handleAction = async (
    action: "generate_missing" | "reset_class_all" | "reset_student",
    studentId?: string,
  ) => {
    if (!classId) return;
    if (
      action === "reset_class_all" &&
      !window.confirm("શું આખા વર્ગના બધા વિદ્યાર્થીઓ માટે નવો PIN જનરેટ કરવો છે? (જેમણે પોતાનો પાસવર્ડ સેટ કર્યો હશે તેમનો પણ નવો PIN બનશે)")
    ) {
      return;
    }
    const key = studentId || action;
    setBusyAction(key);
    try {
      const res = await fetch("/api/students/login-slips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "reset_student"
            ? { action, studentId }
            : { action, classId },
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed");
      if (data.school) setSchool(data.school);
      if (data.schoolClass) setSelectedClass(data.schoolClass);
      if (typeof data.canViewStudentPassword === "boolean") {
        setCanViewStudentPassword(data.canViewStudentPassword);
      }
      setRevealedIds({});
      setStudents(data.students || []);
      setSummary(data.summary || null);
      if (data.school?.code) {
        await buildQrs(data.students || [], data.school.code);
      }
      if (action === "reset_student") {
        toast.success(`નવો 6-અંકનો લોગિન PIN (${data.pin}) તૈયાર છે!`);
      } else {
        toast.success(`${data.issuedCount ?? 0} વિદ્યાર્થીઓ માટે 6-અંકના લોગિન PIN તૈયાર થયા!`);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "PIN જનરેટ કરવામાં ભૂલ થઈ");
    } finally {
      setBusyAction("");
    }
  };

  const triggerPrint = async (rows: SlipStudent[]) => {
    const printable = rows.filter((r) => Boolean(r.pin && r.grNumber));
    if (!printable.length) {
      toast.warning("પ્રિન્ટ માટે પહેલા 'બાકી PIN તૈયાર કરો' બટન દબાવો (અથવા કોઈ સ્લિપ બાકી નથી).");
      return;
    }
    if (school?.code) {
      await buildQrs(printable, school.code);
    }
    setPrintTargets(printable);
    window.setTimeout(() => {
      window.print();
    }, 120);
  };

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (statusFilter === "activated" && !s.isActivated) return false;
      if (statusFilter === "pin_ready" && (!s.pin || s.isActivated)) return false;
      if (statusFilter === "needs_pin" && (s.isActivated || Boolean(s.pin))) return false;
      if (!q) return true;
      return `${s.name} ${s.grNumber} ${s.rollNumber}`.toLowerCase().includes(q);
    });
  }, [students, search, statusFilter]);

  const passwordStudents = useMemo(
    () => filteredStudents.filter((s) => s.isActivated && Boolean(s.studentPassword)),
    [filteredStudents],
  );

  const allPasswordsRevealed = useMemo(
    () =>
      passwordStudents.length > 0 &&
      passwordStudents.every((s) => Boolean(revealedIds[s.studentId])),
    [passwordStudents, revealedIds],
  );

  const toggleRevealPassword = (studentId: string) => {
    setRevealedIds((prev) => ({ ...prev, [studentId]: !prev[studentId] }));
  };

  const toggleAllPasswords = () => {
    if (!passwordStudents.length) return;
    if (allPasswordsRevealed) {
      setRevealedIds((prev) => {
        const next = { ...prev };
        for (const s of passwordStudents) {
          delete next[s.studentId];
        }
        return next;
      });
      return;
    }
    setRevealedIds((prev) => {
      const next = { ...prev };
      for (const s of passwordStudents) {
        next[s.studentId] = true;
      }
      return next;
    });
  };

  const copyStudentPassword = async (studentName: string, password: string) => {
    try {
      await navigator.clipboard.writeText(password);
      toast.success(`${studentName} નો પાસવર્ડ કૉપી થયો`);
    } catch {
      toast.error("પાસવર્ડ કૉપી કરવામાં ભૂલ થઈ");
    }
  };

  const classOptions = useMemo(
    () =>
      classes.map((c) => ({
        value: c.id,
        label: `${c.name} (${c.academicYear})${typeof c._count?.students === "number" ? ` · ${c._count.students} વિદ્યાર્થી` : ""}`,
      })),
    [classes],
  );

  return (
    <>
      <div className="no-print">
        <PageShell
          title="વિદ્યાર્થી લોગિન સ્લિપ અને GR-PIN વ્યવસ્થા"
          subtitle="ઈમેલ કે મોબાઈલ નંબર વગર દરેક વિદ્યાર્થી માટે અલગ 6-અંકનો PIN અને QR સ્લિપ પ્રિન્ટ કરો — કોઈ અન્ય વિદ્યાર્થી બીજાનું ખાતું ખોલી ન શકે"
          icon={<KeyRound className="h-5 w-5" />}
          breadcrumbs={[
            { label: "ડેશબોર્ડ", href: "/dashboard" },
            { label: "વિદ્યાર્થીઓ", href: "/students" },
            { label: "લોગિન PIN સ્લિપ" },
          ]}
          actions={
            <Link href="/students">
              <Button type="button" variant="outline" size="sm">
                <ArrowLeft className="h-4 w-4" />
                વિદ્યાર્થીઓ
              </Button>
            </Link>
          }
        >
          {loadingClasses ? (
            <PageLoader />
          ) : (
            <div className="space-y-5">
              {/* Info Banner */}
              <div className="rounded-2xl border border-[#0f294a]/20 bg-gradient-to-r from-[#091d3a] via-[#0f294a] to-[#0e4a5c] p-4 sm:p-5 text-white shadow-md">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 max-w-3xl">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Zero-Email &amp; Zero-Phone Safe Student Login
                    </span>
                    <h2 className="text-base sm:text-lg font-extrabold">
                      વર્ગવાર GR નંબર + 6-અંકનો વ્યક્તિગત PIN સિસ્ટમ
                    </h2>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      દરેક વિદ્યાર્થીને પોતાના <strong>GR નંબર</strong> અને વર્ગ શિક્ષકે આપેલ અલગ <strong>6-અંકના PIN</strong> થી પ્રથમ લોગિન મળે છે.
                      પ્રથમ લોગિન પર OTP વગર વિદ્યાર્થી તરત પોતાનો પાસવર્ડ સેટ કરી લે છે. પાસવર્ડ ભૂલી જાય તો શિક્ષક ૧ ક્લિકમાં નવો PIN આપી શકે છે.
                    </p>
                  </div>
                  {school?.code && (
                    <div className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-right">
                      <div className="text-[10px] font-semibold text-slate-300">શાળા કોડ (School Code)</div>
                      <div className="font-mono text-base font-black text-amber-300">{school.code}</div>
                    </div>
                  )}
                </div>
              </div>

              {/* Class Selector + Actions */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                  <div className="w-full md:max-w-sm">
                    <Select
                      label="વર્ગ પસંદ કરો (Select Class)"
                      value={classId}
                      emptyLabel="-- વર્ગ પસંદ કરો --"
                      options={classOptions}
                      onChange={(e) => {
                        const next = e.target.value;
                        setClassId(next);
                        void loadClass(next);
                      }}
                    />
                  </div>

                  {classId && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        onClick={() => void handleAction("generate_missing")}
                        loading={busyAction === "generate_missing"}
                        className="bg-[#0f294a] text-white hover:bg-[#163a66]"
                      >
                        <Sparkles className="h-4 w-4 text-amber-300" />
                        બાકી PIN તૈયાર કરો
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void triggerPrint(filteredStudents)}
                        disabled={!summary || summary.pinReady === 0}
                      >
                        <Printer className="h-4 w-4 text-teal-700" />
                        તૈયાર સ્લિપ પ્રિન્ટ ({summary?.pinReady ?? 0})
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleAction("reset_class_all")}
                        loading={busyAction === "reset_class_all"}
                      >
                        <RotateCcw className="h-4 w-4 text-rose-600" />
                        આખા વર્ગનો PIN રીસેટ
                      </Button>
                    </div>
                  )}
                </div>

                {summary && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setStatusFilter("all")}
                      className={cn(
                        "rounded-xl border p-3 text-left transition",
                        statusFilter === "all"
                          ? "border-[#0f294a] bg-slate-50"
                          : "border-slate-200 hover:bg-slate-50",
                      )}
                    >
                      <div className="text-[11px] font-bold text-slate-500">કુલ વિદ્યાર્થી</div>
                      <div className="text-lg font-black text-slate-900 mt-0.5">{summary.total}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("pin_ready")}
                      className={cn(
                        "rounded-xl border p-3 text-left transition",
                        statusFilter === "pin_ready"
                          ? "border-indigo-500 bg-indigo-50/70"
                          : "border-slate-200 hover:bg-slate-50",
                      )}
                    >
                      <div className="text-[11px] font-bold text-indigo-700">સ્લિપ / PIN તૈયાર</div>
                      <div className="text-lg font-black text-indigo-900 mt-0.5">{summary.pinReady}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("activated")}
                      className={cn(
                        "rounded-xl border p-3 text-left transition",
                        statusFilter === "activated"
                          ? "border-emerald-500 bg-emerald-50/70"
                          : "border-slate-200 hover:bg-slate-50",
                      )}
                    >
                      <div className="text-[11px] font-bold text-emerald-700">સક્રિય (પાસવર્ડ સેટ)</div>
                      <div className="text-lg font-black text-emerald-900 mt-0.5">{summary.activated}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("needs_pin")}
                      className={cn(
                        "rounded-xl border p-3 text-left transition",
                        statusFilter === "needs_pin"
                          ? "border-amber-500 bg-amber-50/70"
                          : "border-slate-200 hover:bg-slate-50",
                      )}
                    >
                      <div className="text-[11px] font-bold text-amber-700">PIN બાકી</div>
                      <div className="text-lg font-black text-amber-900 mt-0.5">{summary.needsPin}</div>
                    </button>
                  </div>
                )}
              </div>

              {/* Student PIN Table */}
              {classId && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm font-black text-slate-900">
                      <Users className="h-4 w-4 text-teal-700" />
                      <span>{selectedClass?.name || "વર્ગ"} — વિદ્યાર્થી PIN રજિસ્ટર ({filteredStudents.length})</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      {canViewStudentPassword && passwordStudents.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={toggleAllPasswords}
                          className="shrink-0"
                        >
                          {allPasswordsRevealed ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5 text-slate-600" />
                              બધા પાસવર્ડ છુપાવો
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5 text-emerald-700" />
                              બધા પાસવર્ડ બતાવો
                            </>
                          )}
                        </Button>
                      )}
                      <div className="relative flex-1 sm:w-64">
                        <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="નામ, GR નંબર કે રોલ શોધો..."
                          className="h-9 w-full rounded-xl border border-slate-300 bg-white pl-8 pr-3 text-xs outline-none focus:border-[#0f294a]"
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void loadClass(classId)}
                      >
                        <RefreshCw className={cn("h-3.5 w-3.5", loadingClassData && "animate-spin")} />
                      </Button>
                    </div>
                  </div>

                  {loadingClassData ? (
                    <div className="flex justify-center py-10">
                      <Spinner />
                    </div>
                  ) : filteredStudents.length === 0 ? (
                    <p className="text-sm text-slate-500 text-center py-10">
                      કોઈ વિદ્યાર્થી મળ્યો નથી.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-slate-100 text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                          <tr>
                            <th className="px-3 py-2.5 w-16">Roll</th>
                            <th className="px-3 py-2.5 w-28">GR નંબર</th>
                            <th className="px-3 py-2.5">વિદ્યાર્થીનું નામ</th>
                            <th className="px-3 py-2.5 w-56">
                              {canViewStudentPassword ? "સ્થિતિ / PIN / સ્વ-પાસવર્ડ" : "સ્થિતિ / PIN"}
                            </th>
                            <th className="px-3 py-2.5 text-right w-52">કાર્યવાહી</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredStudents.map((st) => (
                            <tr key={st.studentId} className="hover:bg-slate-50/70">
                              <td className="px-3 py-2.5 font-mono font-bold text-slate-700">
                                {st.rollNumber || "—"}
                              </td>
                              <td className="px-3 py-2.5 font-mono font-bold text-[#0f294a]">
                                {st.grNumber || <span className="text-rose-600">GR બાકી</span>}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-slate-900">
                                {st.name}
                              </td>
                              <td className="px-3 py-2.5">
                                {st.isActivated ? (
                                  <div className="space-y-1">
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                                      <CheckCircle2 className="h-3 w-3" />
                                      સક્રિય (સ્વ-પાસવર્ડ)
                                    </span>
                                    {canViewStudentPassword &&
                                      (st.studentPassword ? (
                                        <div className="flex flex-wrap items-center gap-1">
                                          <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 font-mono text-xs font-bold text-emerald-950 select-all">
                                            {revealedIds[st.studentId]
                                              ? st.studentPassword
                                              : "••••••••"}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => toggleRevealPassword(st.studentId)}
                                            title={
                                              revealedIds[st.studentId]
                                                ? "પાસવર્ડ છુપાવો"
                                                : "પાસવર્ડ બતાવો"
                                            }
                                            aria-label={
                                              revealedIds[st.studentId]
                                                ? "પાસવર્ડ છુપાવો"
                                                : "પાસવર્ડ બતાવો"
                                            }
                                            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                          >
                                            {revealedIds[st.studentId] ? (
                                              <EyeOff className="h-3.5 w-3.5" />
                                            ) : (
                                              <Eye className="h-3.5 w-3.5" />
                                            )}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void copyStudentPassword(st.name, st.studentPassword!)
                                            }
                                            title="પાસવર્ડ કૉપી કરો"
                                            aria-label="પાસવર્ડ કૉપી કરો"
                                            className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                          >
                                            <Copy className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      ) : (
                                        <p className="text-[11px] text-slate-500">
                                          પાસવર્ડ ઉપલબ્ધ નથી — &quot;નવો PIN&quot; થી ફરી સેટ કરાવી શકાય
                                        </p>
                                      ))}
                                    {canViewStudentPassword && st.passwordChangedAt && (
                                      <p className="text-[10px] text-slate-500">
                                        સેટ તારીખ:{" "}
                                        {new Date(st.passwordChangedAt).toLocaleDateString("en-IN", {
                                          day: "2-digit",
                                          month: "short",
                                          year: "numeric",
                                        })}
                                      </p>
                                    )}
                                  </div>
                                ) : st.pin ? (
                                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 font-mono text-xs font-black text-indigo-900">
                                    PIN: {st.pin}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                                    PIN તૈયાર નથી
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {st.pin && st.hasGrNumber && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => void triggerPrint([st])}
                                    >
                                      <Printer className="h-3.5 w-3.5 text-teal-700" />
                                      સ્લિપ
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={busyAction === st.studentId}
                                    onClick={() => void handleAction("reset_student", st.studentId)}
                                  >
                                    {busyAction === st.studentId ? (
                                      <Spinner size="sm" />
                                    ) : (
                                      <RotateCcw className="h-3.5 w-3.5 text-indigo-700" />
                                    )}
                                    {st.isActivated || st.pin ? "નવો PIN" : "PIN આપો"}
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </PageShell>
      </div>

      {/* Printable A4 Cut-out Student Login Slips */}
      <section className="print-area hidden print:block p-2 bg-white text-slate-900">
        <div className="mb-2 flex items-center justify-between border-b border-slate-300 pb-1.5 text-xs">
          <strong>
            {school?.name || "શાળા"} ({school?.code || ""}) — {selectedClass?.name || ""} · વિદ્યાર્થી લોગિન સ્લિપ (કુલ {printTargets.length})
          </strong>
          <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
            <Scissors className="h-3 w-3" />
            કાપીને વિદ્યાર્થીને આપો
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {printTargets.map((st) => (
            <div
              key={st.studentId}
              className="break-inside-avoid rounded-xl border-2 border-dashed border-slate-400 p-3 flex items-center justify-between gap-3 bg-white"
            >
              <div className="min-w-0 flex-1 space-y-1 text-[11px]">
                <div className="font-extrabold text-[#0f294a] text-xs truncate">
                  {school?.name || "શાળા પોર્ટલ"}
                </div>
                <div className="text-[10px] font-bold text-slate-600">
                  {selectedClass?.name || ""} · રોલ નં: {st.rollNumber || "—"}
                </div>
                <div className="text-sm font-black text-slate-950 truncate">
                  {st.name}
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1">
                    <span className="block text-[9px] font-bold text-slate-500">શાળા કોડ</span>
                    <strong className="font-mono text-xs text-slate-900">{school?.code || "—"}</strong>
                  </div>
                  <div className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1">
                    <span className="block text-[9px] font-bold text-slate-500">GR નંબર (ID)</span>
                    <strong className="font-mono text-xs text-slate-900">{st.grNumber}</strong>
                  </div>
                </div>
                <div className="rounded-lg border border-indigo-300 bg-indigo-50 px-2 py-1 flex items-center justify-between">
                  <span className="text-[10px] font-bold text-indigo-900">પ્રથમ લોગિન PIN:</span>
                  <strong className="font-mono text-sm font-black tracking-widest text-indigo-950">
                    {st.pin}
                  </strong>
                </div>
                <p className="text-[9px] text-slate-600 leading-tight pt-0.5">
                  ૧) QR સ્કેન કરો અથવા school.codeatinfotech.com ખોલો.
                  ૨) શાળા કોડ, GR નંબર અને આ PIN નાખી તમારો નવો પાસવર્ડ સેટ કરો.
                </p>
              </div>
              {qrMap[st.studentId] && (
                <div className="shrink-0 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrMap[st.studentId]}
                    alt={`QR ${st.grNumber}`}
                    className="h-24 w-24 rounded-lg border border-slate-200"
                  />
                  <span className="block text-[8px] font-bold text-slate-500 mt-0.5">SCAN TO LOGIN</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
