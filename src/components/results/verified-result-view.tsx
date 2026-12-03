"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  Ban,
  BookOpen,
  Calendar,
  CheckCircle2,
  EyeOff,
  GraduationCap,
  Lock,
  School,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import type { VerifiedResultData } from "@/lib/results/load-verified-result";

function formatVerifiedTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function VerifiedResultView({ data }: { data: VerifiedResultData }) {
  const [shieldMessage, setShieldMessage] = useState<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const triggerShield = (msg: string) => {
      setShieldMessage(msg);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setShieldMessage(null), 2600);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      if (e.key === "PrintScreen") {
        e.preventDefault();
        triggerShield("Screenshot shortcut detected — Verified view is watermarked & read-only.");
        try {
          void navigator.clipboard?.writeText?.("Protected verification result — copying disabled.");
        } catch {
          /* ignore */
        }
        return;
      }
      if (ctrlOrMeta && (k === "p" || k === "s" || k === "c" || k === "u")) {
        e.preventDefault();
        triggerShield(
          k === "p"
            ? "Printing is disabled on verification links. Collect the official signed copy from school."
            : "Saving or copying verification pages is restricted.",
        );
        return;
      }
      if (
        e.key === "F12" ||
        (ctrlOrMeta && e.shiftKey && (k === "i" || k === "s" || k === "c" || k === "j"))
      ) {
        e.preventDefault();
        triggerShield("Capture / inspection shortcut blocked in verification mode.");
      }
    };

    const onBeforePrint = () => {
      triggerShield("Printing is prohibited for digital verification records.");
    };

    const onCopy = (e: ClipboardEvent) => {
      e.preventDefault();
      triggerShield("Copying verified result text is disabled.");
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("beforeprint", onBeforePrint);
    document.addEventListener("copy", onCopy);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("beforeprint", onBeforePrint);
      document.removeEventListener("copy", onCopy);
    };
  }, []);

  const watermarkTileSvg = useMemo(() => {
    const label = `VERIFIED ONLY • ${data.school.code || data.school.udiseCode} • GR:${data.student.grNumber || "-"} • ${data.verificationCode} • NO PRINT`;
    const escaped = label.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="380" height="220" viewBox="0 0 380 220">
      <g transform="rotate(-24 190 110)">
        <text x="190" y="90" text-anchor="middle" fill="#0f172a" fill-opacity="0.085" font-family="Arial, sans-serif" font-size="11.5" font-weight="800" letter-spacing="0.8">${escaped}</text>
        <text x="190" y="132" text-anchor="middle" fill="#0f766e" fill-opacity="0.08" font-family="Arial, sans-serif" font-size="10.5" font-weight="700" letter-spacing="1.2">NOT FOR OFFICIAL PRINT • DIGITAL VERIFICATION</text>
      </g>
    </svg>`;
    return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
  }, [data.school.code, data.school.udiseCode, data.student.grNumber, data.verificationCode]);

  const showSplitSem =
    data.mode === "annual" &&
    data.subjects.some((s) => s.first != null || s.second != null);
  const showGraceAch =
    data.mode === "annual" &&
    data.subjects.some((s) => (s.achievement ?? 0) > 0 || (s.grace ?? 0) > 0);
  const showGrades = data.subjects.some((s) => Boolean(s.grade));

  const resText = String(data.summary.resultText || "");
  const isFail = /નાપાસ|fail/i.test(resText);
  const isPass = /પાસ|pass|ઉપર ચઢાવવામાં/i.test(resText) && !isFail;

  return (
    <>
      {/* Hard print blocker — prints only a prohibition notice instead of marksheet */}
      <div className="vrf-print-blocked hidden fixed inset-0 bg-white text-slate-900 p-10 items-center justify-center text-center">
        <div className="max-w-md border-2 border-rose-600 rounded-2xl p-8">
          <Ban className="h-12 w-12 text-rose-600 mx-auto mb-3" />
          <h1 className="text-xl font-black text-rose-700">Printing Prohibited</h1>
          <p className="mt-2 text-sm font-semibold text-slate-700">
            This QR verification link is strictly for live digital verification only and cannot be printed as an official marksheet.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Reference: {data.verificationCode} · School Code: {data.school.code}
          </p>
        </div>
      </div>

      {/* Screen verification container */}
      <div
        className="vrf-doc-root min-h-screen bg-gradient-to-br from-slate-100 via-teal-50/40 to-slate-200 px-3 py-5 sm:px-6 sm:py-8 select-none"
        onContextMenu={(e) => {
          e.preventDefault();
          setShieldMessage("Context menu disabled on verified result view.");
          setTimeout(() => setShieldMessage(null), 2000);
        }}
        onDragStart={(e) => e.preventDefault()}
      >
        <div className="mx-auto max-w-3xl space-y-4">
          {/* Verified Top Status Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-gradient-to-r from-emerald-950 via-teal-900 to-slate-900 px-4 py-3.5 text-white shadow-lg">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-400/20 border border-emerald-300/40 text-emerald-300">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 border border-emerald-300/40 px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide text-emerald-200 uppercase">
                    <CheckCircle2 className="h-3 w-3" />
                    Verified Authentic School Result
                  </span>
                  <span className="font-mono text-[11px] font-bold text-teal-200 bg-white/10 px-2 py-0.5 rounded-md">
                    {data.verificationCode}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-200 truncate">
                  પ્રમાણિત શાળા પરિણામ • Verified {formatVerifiedTimestamp(data.verifiedAtIso)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl bg-amber-400/15 border border-amber-300/35 px-3 py-1.5 text-[11px] font-bold text-amber-200">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>View-Only · Print Disabled</span>
            </div>
          </div>

          {shieldMessage ? (
            <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800 shadow-sm">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{shieldMessage}</span>
            </div>
          ) : null}

          {/* Main Protected Result Sheet with Dense Watermark Overlay */}
          <div
            className={`relative overflow-hidden rounded-3xl border border-slate-300 bg-white shadow-xl transition-all duration-150 ${
              shieldMessage ? "blur-sm" : ""
            }`}
          >
            {/* Full-sheet diagonal tiled watermark layer (overlayed across everything) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30"
              style={{
                backgroundImage: watermarkTileSvg,
                backgroundRepeat: "repeat",
              }}
            />

            {/* Large centered translucent stamp watermark */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center overflow-hidden"
            >
              <div className="-rotate-25 rounded-3xl border-4 border-teal-800/15 px-6 py-4 text-center">
                <p className="text-lg sm:text-2xl font-black tracking-widest text-slate-900/12 uppercase">
                  VERIFIED DIGITAL VIEW ONLY
                </p>
                <p className="text-xs sm:text-sm font-extrabold tracking-wider text-teal-900/15 mt-0.5">
                  SCHOOL CODE: {data.school.code || data.school.udiseCode} • DO NOT PRINT OR SCREENSHOT
                </p>
              </div>
            </div>

            {shieldMessage ? (
              <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/60 text-white p-6 text-center">
                <div className="max-w-xs rounded-2xl bg-slate-900 border border-white/20 p-5">
                  <EyeOff className="h-8 w-8 mx-auto text-amber-300 mb-2" />
                  <p className="font-bold text-sm">{shieldMessage}</p>
                </div>
              </div>
            ) : null}

            {/* Card Content */}
            <div className="relative z-10 p-4 sm:p-7 space-y-5">
              {/* School Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-800 border border-teal-200">
                    <School className="h-6 w-6" />
                  </div>
                  <div>
                    <h1 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">
                      {data.school.nameGu}
                    </h1>
                    {data.school.nameEn && data.school.nameEn !== data.school.nameGu ? (
                      <p className="text-xs sm:text-sm font-bold text-slate-700">{data.school.nameEn}</p>
                    ) : null}
                    {data.school.address ? (
                      <p className="text-xs text-slate-500 mt-0.5">{data.school.address}</p>
                    ) : null}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span className="rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-slate-800 font-mono">
                        Code: {data.school.code || "—"}
                      </span>
                      {data.school.udiseCode ? (
                        <span className="rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-slate-800 font-mono">
                          UDISE: {data.school.udiseCode}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="sm:text-right shrink-0">
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200 px-3 py-1 text-xs font-extrabold text-teal-900">
                    <Calendar className="h-3.5 w-3.5" />
                    {data.exam.academicYear}
                  </span>
                  <p className="mt-1.5 text-xs font-bold text-slate-800">
                    {data.exam.termLabelGu || data.exam.termLabelEn || data.exam.name}
                  </p>
                  {data.exam.termLabelEn && data.exam.termLabelGu ? (
                    <p className="text-[11px] text-slate-500">{data.exam.termLabelEn}</p>
                  ) : null}
                </div>
              </div>

              {/* Student Details */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/75 p-4">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-teal-800 mb-3">
                  <UserCheck className="h-4 w-4" />
                  <span>Student Details · વિદ્યાર્થીની વિગતો</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <p className="text-[11px] font-semibold text-slate-500">Full Name / વિદ્યાર્થીનું નામ</p>
                    <p className="text-sm sm:text-base font-extrabold text-slate-900 mt-0.5">
                      {data.student.nameGu || data.student.nameEn}
                    </p>
                    {data.student.nameEn && data.student.nameGu && data.student.nameEn !== data.student.nameGu ? (
                      <p className="text-xs font-semibold text-slate-600">{data.student.nameEn}</p>
                    ) : null}
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500">Standard & Division / ધોરણ-વર્ગ</p>
                    <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                      Std {data.student.standard || "—"}{data.student.section ? ` - ${data.student.section}` : ""}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500">G.R. Number / જી.આર. નં.</p>
                    <p className="text-sm font-bold text-slate-900 font-mono mt-0.5">
                      {data.student.grNumber || "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500">Roll / Exam No. / રોલ નંબર</p>
                    <p className="text-sm font-bold text-slate-900 font-mono mt-0.5">
                      {data.student.rollNumber || "—"}
                      {data.student.seatNumber ? ` (Seat: ${data.student.seatNumber})` : ""}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500">Date of Birth / જન્મ તારીખ</p>
                    <p className="text-sm font-bold text-slate-900 font-mono mt-0.5">
                      {data.student.dateOfBirth || "—"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Overall Score KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                  <p className="text-[11px] font-bold text-slate-500 uppercase">Total Marks</p>
                  <p className="mt-1 text-xl font-black text-slate-900">
                    {data.summary.obtained != null ? data.summary.obtained : "—"}
                    {data.summary.max != null ? (
                      <span className="text-xs font-bold text-slate-500"> / {data.summary.max}</span>
                    ) : null}
                  </p>
                </div>

                <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5">
                  <p className="text-[11px] font-bold text-teal-800 uppercase">Percentage</p>
                  <p className="mt-1 text-xl font-black text-teal-950">
                    {data.summary.percentage != null ? `${Number(data.summary.percentage).toFixed(2)}%` : "—"}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                  <p className="text-[11px] font-bold text-slate-500 uppercase">
                    {!isFail && data.summary.rank != null && data.summary.rank > 0
                      ? "Grade & Rank"
                      : "Grade"}
                  </p>
                  <p className="mt-1 text-xl font-black text-slate-900">
                    {data.summary.grade || "—"}
                    {!isFail && data.summary.rank != null && data.summary.rank > 0 ? (
                      <span className="ml-2 text-xs font-extrabold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                        Rank #{data.summary.rank}
                      </span>
                    ) : null}
                  </p>
                </div>

                <div
                  className={`rounded-2xl border p-3.5 ${
                    isFail
                      ? "border-rose-200 bg-rose-50/80"
                      : isPass
                        ? "border-emerald-200 bg-emerald-50/80"
                        : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <p className="text-[11px] font-bold text-slate-600 uppercase">Result Status</p>
                  <p
                    className={`mt-1 text-sm sm:text-base font-black leading-snug ${
                      isFail ? "text-rose-700" : isPass ? "text-emerald-800" : "text-slate-800"
                    }`}
                  >
                    {data.summary.resultText || "Published"}
                  </p>
                </div>
              </div>

              {/* Subject-wise Breakdown Table */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    <BookOpen className="h-4 w-4 text-teal-700" />
                    <span>Subject-Wise Marks · વિષયવાર ગુણ</span>
                  </div>
                  {data.summary.passNumber ? (
                    <span className="text-xs font-bold text-slate-600">
                      Pass No: <span className="font-mono text-slate-900">{data.summary.passNumber}</span>
                    </span>
                  ) : null}
                </div>

                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-xs sm:text-sm text-left border-collapse">
                    <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Subject / વિષય</th>
                        <th className="py-2.5 px-2.5 text-center">Max</th>
                        {showSplitSem ? (
                          <>
                            <th className="py-2.5 px-2.5 text-center">Sem 1</th>
                            <th className="py-2.5 px-2.5 text-center">Sem 2</th>
                          </>
                        ) : (
                          <th className="py-2.5 px-2.5 text-center">Obtained</th>
                        )}
                        {showGraceAch ? (
                          <>
                            <th className="py-2.5 px-2 text-center">Ach.</th>
                            <th className="py-2.5 px-2 text-center">Grace</th>
                          </>
                        ) : null}
                        <th className="py-2.5 px-2.5 text-center">Final</th>
                        {showGrades ? <th className="py-2.5 px-2.5 text-center">Grade</th> : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {data.subjects.map((sub, idx) => (
                        <tr key={`${sub.nameEn}-${idx}`} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-semibold text-slate-900">
                            <div>{sub.nameGu}</div>
                            {sub.nameEn && sub.nameEn !== sub.nameGu ? (
                              <div className="text-[11px] font-medium text-slate-500">{sub.nameEn}</div>
                            ) : null}
                          </td>
                          <td className="py-2.5 px-2.5 text-center text-slate-600 font-mono">
                            {sub.maxMarks > 0 ? sub.maxMarks : "—"}
                          </td>
                          {showSplitSem ? (
                            <>
                              <td className="py-2.5 px-2.5 text-center font-mono text-slate-800">
                                {sub.first != null ? sub.first : "—"}
                              </td>
                              <td className="py-2.5 px-2.5 text-center font-mono text-slate-800">
                                {sub.second != null ? sub.second : "—"}
                              </td>
                            </>
                          ) : (
                            <td className="py-2.5 px-2.5 text-center font-mono font-bold text-slate-800">
                              {sub.isAbsent ? (
                                <span className="text-rose-600 font-extrabold">AB</span>
                              ) : sub.obtained != null ? (
                                sub.obtained
                              ) : (
                                "—"
                              )}
                            </td>
                          )}
                          {showGraceAch ? (
                            <>
                              <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                                {sub.achievement ? sub.achievement : "—"}
                              </td>
                              <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                                {sub.grace ? sub.grace : "—"}
                              </td>
                            </>
                          ) : null}
                          <td className="py-2.5 px-2.5 text-center font-mono font-extrabold text-teal-900">
                            {sub.isAbsent ? (
                              <span className="text-rose-600">AB</span>
                            ) : sub.finalMarks != null ? (
                              sub.finalMarks
                            ) : (
                              "—"
                            )}
                          </td>
                          {showGrades ? (
                            <td className="py-2.5 px-2.5 text-center font-bold text-slate-800">
                              {sub.grade || "—"}
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Attendance & Security Footer */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
                <div className="flex items-center gap-2 font-semibold">
                  <GraduationCap className="h-4 w-4 text-amber-700 shrink-0" />
                  <span>
                    {data.summary.attendancePresent != null && data.summary.attendanceTotal != null
                      ? `Attendance: ${data.summary.attendancePresent} / ${data.summary.attendanceTotal} days`
                      : "Digital Verification Record — School Office Maintains Official Register"}
                  </span>
                </div>
                <span className="font-mono text-[11px] font-bold text-amber-900">
                  {data.verificationCode} · NO PRINT / COPY
                </span>
              </div>
            </div>
          </div>

          <p className="text-center text-[11px] font-medium text-slate-500">
            <Award className="inline h-3.5 w-3.5 mr-1 text-teal-700" />
            Verified directly from school examination database · {data.school.nameEn}
          </p>
        </div>
      </div>

      <style jsx global>{`
        .vrf-doc-root,
        .vrf-doc-root * {
          -webkit-user-select: none !important;
          user-select: none !important;
          -webkit-touch-callout: none !important;
        }
        @media print {
          html,
          body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .vrf-doc-root {
            display: none !important;
            visibility: hidden !important;
          }
          .vrf-print-blocked {
            display: flex !important;
            visibility: visible !important;
          }
        }
      `}</style>
    </>
  );
}
