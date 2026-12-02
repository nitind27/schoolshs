"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BellRing, Check, Copy, ExternalLink, Send, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type Audience = "app_teachers" | "all_teachers" | "all_staff";

export type ReleaseTermOption = {
  key: string;
  labelGu: string;
  labelEn: string;
};

export function ReleaseResultLinkButton({
  examId,
  classId,
  standard,
  terms = [],
  defaultTermKey = "",
  buttonLabel = "લિંક જાહેર કરો / Notify App",
  compact = false,
}: {
  examId: string;
  classId?: string;
  standard?: string;
  terms?: ReleaseTermOption[];
  defaultTermKey?: string;
  buttonLabel?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [termKey, setTermKey] = useState(defaultTermKey);
  const [audience, setAudience] = useState<Audience>("app_teachers");
  const [stats, setStats] = useState<{
    mobileAppTeacherCount: number;
    totalActiveTeacherCount: number;
    totalStaffCount: number;
  } | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    notifiedCount: number;
    targetUsed: string;
    generalUrl: string;
    recipients: Array<{ id: string; name: string; role: string }>;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const loadStats = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/results/release-link?examId=${encodeURIComponent(examId)}${classId ? `&classId=${encodeURIComponent(classId)}` : ""}`,
        { cache: "no-store" },
      );
      if (res.ok) {
        const d = await res.json();
        setStats(d);
      }
    } catch {
      /* ignore */
    }
  }, [examId, classId]);

  const openModal = () => {
    setTermKey(defaultTermKey);
    setResult(null);
    setError(null);
    setOpen(true);
    void loadStats();
  };

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const sendRelease = async () => {
    setSending(true);
    setError(null);
    try {
      const cleanStd = String(standard || "").replace(/^0+/, "");
      const isPrimaryUpper = ["1", "2", "3", "4", "5", "6", "7", "8"].includes(cleanStd);
      const sem =
        isPrimaryUpper && termKey === "mid1"
          ? "sem1"
          : isPrimaryUpper && (termKey === "mid2" || termKey === "final")
            ? "sem2"
            : termKey === "__sem1"
              ? "sem1"
              : termKey === "__sem2"
                ? "sem2"
                : undefined;

      const resolvedTermKey =
        termKey.startsWith("__") ? "" : termKey;

      const res = await fetch("/api/results/release-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId,
          classId: classId || undefined,
          termKey: resolvedTermKey || undefined,
          sem,
          audience,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Failed to send notifications");
      }
      setResult(json);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to release link");
    } finally {
      setSending(false);
    }
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={openModal}
        className={
          compact
            ? "gap-1 border-teal-300 text-teal-800 hover:bg-teal-50"
            : "gap-1.5 border-teal-600 text-teal-800 hover:bg-teal-50 font-semibold"
        }
      >
        <BellRing className="h-3.5 w-3.5" />
        {buttonLabel}
      </Button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="w-full max-w-lg max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
              <div className="shrink-0 bg-gradient-to-r from-teal-700 to-emerald-700 text-white px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BellRing className="h-5 w-5 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-black truncate">
                      સ્ટાફ / શિક્ષક એપમાં પરિણામ લિંક મોકલો
                    </h3>
                    <p className="text-[11px] text-emerald-100 truncate">
                      Notify Teachers with App-Password Protected Result Link
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-white/20 shrink-0"
                  aria-label="Close modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 text-sm">
                {stats && (
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-teal-50 border border-teal-200 p-2.5">
                      <div className="text-lg font-black text-teal-800 tabular-nums">
                        {stats.mobileAppTeacherCount}
                      </div>
                      <div className="text-[11px] font-semibold text-teal-700">
                        App Teachers
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                      <div className="text-lg font-black text-slate-800 tabular-nums">
                        {stats.totalActiveTeacherCount}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-600">
                        All Teachers
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                      <div className="text-lg font-black text-slate-800 tabular-nums">
                        {stats.totalStaffCount}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-600">
                        Total Staff
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    પરીક્ષા પસંદ કરો / Exam Scope
                  </label>
                  <select
                    value={termKey}
                    onChange={(e) => setTermKey(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-300 px-3 text-sm bg-white"
                  >
                    <option value="">સંપૂર્ણ / વાર્ષિક પરિણામ (Full / Annual Result)</option>
                    {terms.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.labelGu} ({t.labelEn})
                      </option>
                    ))}
                    {terms.length === 0 && (
                      <>
                        <option value="__sem1">પ્રથમ પરીક્ષા (First Exam / Sem 1)</option>
                        <option value="__sem2">દ્વિતીય પરીક્ષા (Second Exam / Sem 2)</option>
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    નોટિફિકેશન કોને મોકલવું? / Notification Recipients
                  </label>
                  <div className="space-y-1.5">
                    {(
                      [
                        {
                          id: "app_teachers",
                          title: "ફક્ત એપ વાપરતા શિક્ષકો (Mobile App Teachers Only)",
                          desc: "Sends link only to teacher accounts active on the app (students never notified).",
                        },
                        {
                          id: "all_teachers",
                          title: "બધા સક્રિય શિક્ષકો (All Active Teachers)",
                          desc: "Notifies every active school teacher account via notification bell & app.",
                        },
                        {
                          id: "all_staff",
                          title: "બધા સ્ટાફ અને શિક્ષકો (All Staff & Teachers)",
                          desc: "Includes Teachers, Supervisors, Clerks & School Admin.",
                        },
                      ] as const
                    ).map((opt) => (
                      <label
                        key={opt.id}
                        className={`flex items-start gap-2.5 rounded-xl border p-2.5 cursor-pointer transition-colors ${
                          audience === opt.id
                            ? "border-teal-600 bg-teal-50/70"
                            : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="radio"
                          name="releaseAudience"
                          checked={audience === opt.id}
                          onChange={() => setAudience(opt.id)}
                          className="mt-0.5 accent-teal-700"
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-900">{opt.title}</div>
                          <div className="text-[11px] text-slate-500">{opt.desc}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                {error ? (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-700">
                    {error}
                  </div>
                ) : null}

                {result ? (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs">
                      <Users className="h-4 w-4 shrink-0" />
                      <span>
                        ✅ {result.notifiedCount} શિક્ષકોના એકાઉન્ટમાં પરિણામ લિંક મોકલાઈ ગઈ!
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        readOnly
                        value={result.generalUrl}
                        className="flex-1 min-w-0 h-9 rounded-lg border border-emerald-300 bg-white px-2.5 text-xs font-mono text-slate-700"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => copyLink(result.generalUrl)}
                        className="shrink-0 gap-1"
                      >
                        {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied ? "Copied" : "Copy"}
                      </Button>
                      <a
                        href={result.generalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-9 px-2.5 items-center rounded-lg bg-emerald-700 text-white text-xs font-bold gap-1 shrink-0"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Open
                      </a>
                    </div>
                    {result.recipients.length > 0 && (
                      <div className="text-[11px] text-emerald-900 max-h-24 overflow-y-auto rounded-lg bg-white/70 border border-emerald-200/70 p-2 leading-relaxed">
                        Sent to: {result.recipients.map((r) => r.name).join(", ")}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>

              <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-5 py-3 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  બંધ / Close
                </Button>
                <Button
                  type="button"
                  disabled={sending}
                  onClick={sendRelease}
                  className="bg-teal-700 hover:bg-teal-800 gap-1.5"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sending ? "મોકલી રહ્યા છીએ..." : "નોટિફિકેશન અને લિંક મોકલો"}
                </Button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
