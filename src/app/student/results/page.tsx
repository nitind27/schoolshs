"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  useStudentData,
  StudentLoading,
  StudentError,
  StudentPageHeader,
  StudentSection,
  StudentEmptyState,
} from "@/components/student-portal/student-portal-ui";
import {
  Award,
  Printer,
  TrendingUp,
  Medal,
  BookOpen,
  ShieldCheck,
  QrCode,
  Copy,
  Check,
  Send,
  Phone,
  X,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import { useT } from "@/i18n/locale-provider";

type MarksheetRequestSummary = {
  id: string;
  examId: string | null;
  status: string;
  statusLabelGu: string;
  adminRemark: string | null;
};

type VerifyApiResult = {
  valid: boolean;
  verifyUrl?: string;
  verificationCode?: string;
  error?: string;
  data?: {
    student: { nameEn: string; nameGu: string; grNumber: string; standard: string; section: string };
    exam: { name: string; academicYear: string; termLabelGu?: string };
    school: { nameEn: string; nameGu: string };
    summary: {
      obtained: number | null;
      max: number | null;
      percentage: number | null;
      grade: string | null;
      rank: number | null;
      resultText: string | null;
    };
  };
};

const REASONS = [
  "સ્કોલરશીપ ફોર્મ માટે અસલ માર્કશીટ જોઈએ છે",
  "નવા પ્રવેશ / એડમિશન માટે અસલ માર્કશીટ જોઈએ છે",
  "સરકારી દસ્તાવેજ ચકાસણી માટે જરૂરી છે",
  "અન્ય કારણ (નીચે નોંધ લખો)",
];

export default function StudentResultsPage() {
  const t = useT();
  const { student, loading, error } = useStudentData();

  const [existingRequests, setExistingRequests] = useState<MarksheetRequestSummary[]>([]);
  const [reqTarget, setReqTarget] = useState<{
    examId: string;
    examName: string;
    academicYear: string;
  } | null>(null);
  const [reqReason, setReqReason] = useState(REASONS[0]);
  const [reqNote, setReqNote] = useState("");
  const [reqBusy, setReqBusy] = useState(false);
  const [reqMsg, setReqMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrInput, setQrInput] = useState("");
  const [qrBusy, setQrBusy] = useState(false);
  const [qrResult, setQrResult] = useState<VerifyApiResult | null>(null);

  const loadMyRequests = useCallback(async () => {
    try {
      const res = await fetch("/api/student-portal/requests", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setExistingRequests(json.requests || []);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadMyRequests();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadMyRequests]);

  if (loading) return <StudentLoading />;
  if (error || !student) return <StudentError message={error || t("studentPortal.loadError")} />;

  const copyVerifyUrl = async (token: string) => {
    const url = `https://school.codeatinfotech.com/verify/result/${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      window.setTimeout(() => setCopiedToken(null), 2000);
    } catch {
      /* ignore */
    }
  };

  const handleSubmitMarksheetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqTarget) return;
    setReqBusy(true);
    setReqMsg(null);
    try {
      const combinedReason = reqNote.trim()
        ? `${reqReason} — ${reqNote.trim()}`
        : reqReason;
      const res = await fetch("/api/student-portal/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "marksheet_print",
          examId: reqTarget.examId,
          examName: reqTarget.examName,
          academicYear: reqTarget.academicYear,
          reason: combinedReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setReqMsg({ type: "err", text: json.error || "વિનંતી મોકલી શકાઈ નથી" });
      } else {
        setReqMsg({
          type: "ok",
          text:
            json.message ||
            "તમારી અસલ માર્કશીટની વિનંતી શાળા એડમિનને મોકલી દેવામાં આવી છે.",
        });
        await loadMyRequests();
      }
    } catch {
      setReqMsg({ type: "err", text: "નેટવર્ક ખામી: વિનંતી મોકલી શકાઈ નથી" });
    } finally {
      setReqBusy(false);
    }
  };

  const handleQrVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrInput.trim()) return;
    setQrBusy(true);
    setQrResult(null);
    try {
      const res = await fetch("/api/verify/result", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qrValue: qrInput.trim() }),
      });
      const json = (await res.json()) as VerifyApiResult;
      setQrResult(json);
    } catch {
      setQrResult({ valid: false, error: "ચકાસણી થઈ શકી નથી" });
    } finally {
      setQrBusy(false);
    }
  };

  const schoolPhone = student.school?.phone || null;

  const reportCards = (student.reportCards as Record<string, unknown>[]) || [];
  const examResults = (student.examResults as Record<string, unknown>[]) || [];
  const examSummary =
    (student.examSummary as Array<{
      examId: string;
      verifyToken?: string;
      termKey: string;
      termLabelEn?: string;
      termLabelGu?: string;
      academicYear?: string;
      seatNumber?: string;
      obtained?: number;
      max?: number;
      percent?: number;
      grade?: string;
      result?: string;
    }>) || [];

  return (
    <div className="space-y-6 max-w-5xl pb-10">
      <StudentPageHeader
        icon={Award}
        title={t("studentPortal.myResults") || "My Academic Results"}
        subtitle={
          t("studentPortal.resultsSubtitle") ||
          "Official School Marksheets, Report Cards & Subject Scores"
        }
        backHref="/student"
        backLabel="Back to Dashboard"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setQrOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <QrCode className="h-4 w-4" />
              QR ચકાસણી / Verify QR
            </button>
            <Link
              href="/student/requests"
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700"
            >
              <Send className="h-3.5 w-3.5" />
              માર્કશીટ વિનંતીઓ
            </Link>
          </div>
        }
      />

      {/* QR Verify Inline Checker */}
      {qrOpen && (
        <StudentSection
          title="ભૌતિક માર્કશીટ QR ચકાસણી / Verify Result QR Code"
          description="માર્કશીટ પર રહેલ QR કોડ લિંક અથવા ટોકન અહીં નાખીને પરિણામની સત્યતા ચકાસો"
          icon={QrCode}
          action={
            <button
              type="button"
              onClick={() => setQrOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          }
        >
          <form onSubmit={handleQrVerify} className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="https://school.codeatinfotech.com/verify/result/... અથવા ટોકન પેસ્ટ કરો"
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-teal-500"
            />
            <button
              type="submit"
              disabled={qrBusy}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {qrBusy ? "ચકાસી રહ્યા છીએ..." : "ચકાસો / Verify"}
            </button>
          </form>

          {qrResult && (
            <div
              className={`mt-4 rounded-2xl border p-4 ${
                qrResult.valid && qrResult.data
                  ? "border-emerald-200 bg-emerald-50/70"
                  : "border-rose-200 bg-rose-50"
              }`}
            >
              {qrResult.valid && qrResult.data ? (
                <div className="space-y-2 text-xs text-slate-700">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-800 text-sm">
                      <CheckCircle2 className="h-4 w-4" /> અધિકૃત શાળા પરિણામ ચકાસાયું (Verified)
                    </span>
                    <span className="font-mono text-[11px] text-emerald-700">
                      Code: {qrResult.verificationCode}
                    </span>
                  </div>
                  <p className="font-bold text-slate-900">
                    {qrResult.data.student.nameGu || qrResult.data.student.nameEn} · ધો.{" "}
                    {qrResult.data.student.standard}-{qrResult.data.student.section} (GR:{" "}
                    {qrResult.data.student.grNumber})
                  </p>
                  <p>
                    {qrResult.data.exam.name} ({qrResult.data.exam.academicYear}) · કુલ:{" "}
                    <strong>
                      {qrResult.data.summary.obtained}/{qrResult.data.summary.max}
                    </strong>{" "}
                    ({qrResult.data.summary.percentage}% · Grade {qrResult.data.summary.grade} ·{" "}
                    {qrResult.data.summary.resultText})
                  </p>
                  {qrResult.verifyUrl && (
                    <a
                      href={qrResult.verifyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 font-bold text-teal-700 hover:underline pt-1"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      વેબ વેરિફિકેશન પેજ ખોલો ({qrResult.verifyUrl})
                    </a>
                  )}
                </div>
              ) : (
                <p className="flex items-center gap-2 text-xs font-bold text-rose-700">
                  <AlertCircle className="h-4 w-4" />
                  {qrResult.error || "QR કોડ અમાન્ય છે."}
                </p>
              )}
            </div>
          )}
        </StudentSection>
      )}

      {/* Aggregate Results Overview */}
      {reportCards.length > 0 && (
        <section className="student-subhero">
          <div className="relative z-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 bg-white/10 text-[#f3d89a]">
                <Medal className="h-6 w-6" />
              </div>
              <div>
                <span className="student-subhero-kicker">Academic Record</span>
                <h2 className="mt-1.5 text-xl font-extrabold sm:text-2xl">
                  {reportCards.length} Published Report {reportCards.length === 1 ? "Card" : "Cards"}
                </h2>
                <p className="mt-0.5 text-xs text-teal-100/80">
                  Class {student.standard || "—"}-{student.section || "—"} • Roll: {student.rollNumber || "—"}
                </p>
              </div>
            </div>
            <span className="student-hero-chip w-fit">
              <span>Format</span>
              <strong>Official School</strong>
            </span>
          </div>
        </section>
      )}

      {examSummary.length > 0 && (
        <StudentSection
          title={t("studentPortal.examSummaryTitle")}
          description={t("studentPortal.examSummaryDesc")}
          icon={Award}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {examSummary.map((item) => {
              const isFail = item.result === "fail";
              const isPass = item.result === "pass";
              return (
                <div
                  key={`${item.examId}-${item.termKey}`}
                  className="rounded-2xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {item.termLabelGu || item.termLabelEn}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">{item.academicYear}</p>
                    </div>
                    <span
                      className={
                        isPass
                          ? "rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800"
                          : isFail
                            ? "rounded-full bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-800"
                            : "rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600"
                      }
                    >
                      {isPass ? t("examResults.pass") : isFail ? t("examResults.fail") : t("examResults.pending")}
                    </span>
                  </div>
                  <p className="mt-3 text-lg font-black text-slate-900">
                    {item.obtained}/{item.max} · {item.percent}% · {item.grade}
                  </p>
                  {item.seatNumber ? (
                    <p className="mt-1 text-xs text-slate-500">
                      {t("studentPortal.seatNo")}: {item.seatNumber}
                    </p>
                  ) : null}
                  {item.verifyToken ? (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <Link
                        href={`/verify/result/${encodeURIComponent(item.verifyToken)}`}
                        target="_blank"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Verify Online</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => void copyVerifyUrl(item.verifyToken!)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                      >
                        {copiedToken === item.verifyToken ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            <span className="text-emerald-700">Link Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy Verify URL</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </StudentSection>
      )}

      {reportCards.length > 0 ? (
        <div className="space-y-4">
          {reportCards.map((rc) => {
            const pct = (rc.percentage as number)?.toFixed?.(1) ?? rc.percentage;
            const resStr = String(rc.result || "");
            const isFail = resStr.includes("નાપાસ") || /\bfail\b/i.test(resStr);
            const rank =
              !isFail && rc.rank != null && Number(rc.rank) > 0 ? Number(rc.rank) : null;
            const examIdStr = rc.examId != null ? String(rc.examId) : "";
            const matchedRequest = examIdStr
              ? existingRequests.find((req) => req.examId === examIdStr)
              : undefined;

            return (
              <div
                key={rc.id as string}
                className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-sm hover:shadow-md transition-all duration-200 hover:border-teal-300"
              >
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-4">
                    <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 border border-teal-200 p-3">
                      <Award className="h-7 w-7" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-teal-100/80 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                          {String(rc.academicYear || student.financialYear)}
                        </span>
                        <Badge status={isFail ? "rejected" : "approved"} />
                        {matchedRequest && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                            {matchedRequest.statusLabelGu}
                          </span>
                        )}
                      </div>

                      <h3 className="mt-1 text-lg sm:text-xl font-bold text-slate-900">
                        {t("results.reportCardClass", {
                          standard: rc.standard as string,
                          year: rc.academicYear as string,
                        })}
                      </h3>

                      <p className="text-xs sm:text-sm text-slate-500 mt-1">
                        Total Marks:{" "}
                        <span className="font-bold text-slate-800">{String(rc.totalMarks || "—")}</span> • Grade:{" "}
                        <span className="font-bold text-emerald-700">{String(rc.grade || "A")}</span>
                        {rank && (
                          <>
                            {" "}• Class Rank: <span className="font-bold text-amber-600">#{rank}</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Highlights & Request / Verify Actions */}
                  <div className="flex flex-wrap items-center gap-3 sm:gap-4 shrink-0">
                    {rank && (
                      <div className="flex items-center gap-2 rounded-2xl bg-amber-50/80 border border-amber-200 px-3.5 py-2">
                        <Medal className="h-5 w-5 text-amber-600" />
                        <div>
                          <p className="text-[10px] uppercase font-bold text-amber-700">Rank</p>
                          <p className="text-base font-extrabold text-amber-800">#{rank}</p>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-2 rounded-2xl border border-teal-200 bg-teal-50/60 px-4 py-2">
                      <TrendingUp className="h-5 w-5 text-teal-600" />
                      <div>
                        <p className="text-[10px] uppercase font-bold text-teal-700">Percentage</p>
                        <p className="text-lg font-black text-slate-900">{pct}%</p>
                      </div>
                    </div>

                    {typeof rc.verifyToken === "string" && rc.verifyToken ? (
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/verify/result/${encodeURIComponent(rc.verifyToken)}`}
                          target="_blank"
                        >
                          <Button
                            variant="outline"
                            className="gap-1.5 rounded-xl border-emerald-300 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 text-xs font-bold py-2.5"
                          >
                            <ShieldCheck className="h-4 w-4" />
                            <span>Verify Link</span>
                          </Button>
                        </Link>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void copyVerifyUrl(String(rc.verifyToken))}
                          title="Copy Verification URL"
                          className="rounded-xl px-2.5 py-2.5"
                        >
                          {copiedToken === rc.verifyToken ? (
                            <Check className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    ) : null}

                    {rc.examId != null && (
                      <Button
                        type="button"
                        onClick={() => {
                          setReqMsg(null);
                          setReqNote("");
                          setReqTarget({
                            examId: String(rc.examId),
                            examName: `ધોરણ ${String(rc.standard || student.standard || "")} પરિણામ (${String(rc.academicYear || student.financialYear || "")})`,
                            academicYear: String(rc.academicYear || student.financialYear || ""),
                          });
                        }}
                        className="gap-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl shadow-sm text-xs font-bold py-2.5"
                      >
                        <Printer className="h-4 w-4" />
                        <span>અસલ માર્કશીટ / Print Request</span>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : examSummary.length === 0 ? (
        <StudentEmptyState
          icon={Award}
          title={t("results.notPublished") || "No Published Results"}
          description={
            t("studentPortal.resultsEmptyHint") ||
            "Report cards will appear here once term exams are evaluated and published by your class teacher."
          }
        />
      ) : null}

      {/* Subject-Wise Marks Breakdown Table */}
      {examResults.length > 0 && (
        <StudentSection
          title={t("studentPortal.subjectWiseMarks") || "Subject-Wise Marks Breakdown"}
          description={t("studentPortal.subjectWiseDesc") || "Individual test marks across academic subjects"}
          icon={BookOpen}
        >
          <div className="student-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t("results.exam") || "Exam"}</th>
                  <th>{t("results.subject") || "Subject"}</th>
                  <th className="text-right">{t("results.obtained") || "Obtained"}</th>
                  <th className="text-right">{t("results.achievement") || "Out Of / Max"}</th>
                  <th className="text-right">{t("results.grace") || "Grace"}</th>
                  <th>{t("results.grade") || "Grade"}</th>
                </tr>
              </thead>
              <tbody>
                {examResults.map((r) => (
                  <tr key={r.id as string}>
                    <td className="font-semibold text-slate-900">
                      {(r.exam as { name: string })?.name}
                    </td>
                    <td className="font-medium text-slate-700">
                      {(r.subject as { name: string })?.name}
                    </td>
                    <td className="text-right font-black text-teal-700">
                      {r.marksObtained as number}
                    </td>
                    <td className="text-right text-slate-600">
                      {(r.achievementMarks as number) || "—"}
                    </td>
                    <td className="text-right text-slate-600">
                      {(r.graceMarks as number) || "—"}
                    </td>
                    <td>
                      <span className="inline-flex rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                        {r.grade as string}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </StudentSection>
      )}

      {/* Print Marksheet -> Contact Admin / Submit Request Modal */}
      {reqTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                  ઓફિસિયલ માર્કશીટ વિનંતી
                </span>
                <h3 className="mt-1.5 text-lg font-extrabold text-slate-900">
                  અસલ માર્કશીટ માટે એડમિનનો સંપર્ક કરો
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReqTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              જો તમને સહી-સિક્કાવાળી અસલ પ્રિન્ટ માર્કશીટ ({reqTarget.examName}) જોઈએ છે, તો કૃપા કરીને શાળા એડમિન / ઓફિસનો સંપર્ક કરો અથવા નીચેથી ઓનલાઈન વિનંતી મોકલો.
            </p>

            {schoolPhone && (
              <a
                href={`tel:${schoolPhone}`}
                className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800 hover:bg-teal-100"
              >
                <Phone className="h-4 w-4" />
                શાળા એડમિન ફોન: {schoolPhone}
              </a>
            )}

            {reqMsg && (
              <div
                className={`mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                  reqMsg.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {reqMsg.type === "ok" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{reqMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleSubmitMarksheetRequest} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">કારણ પસંદ કરો</label>
                <select
                  value={reqReason}
                  onChange={(e) => setReqReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-teal-500"
                >
                  {REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  વધારાની નોંધ (વૈકલ્પિક)
                </label>
                <textarea
                  rows={2}
                  value={reqNote}
                  onChange={(e) => setReqNote(e.target.value)}
                  placeholder="દા.ત. તાત્કાલિક સ્કોલરશીપ માટે જરૂરી..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-teal-500"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReqTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  બંધ કરો
                </button>
                <button
                  type="submit"
                  disabled={reqBusy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  {reqBusy ? "મોકલી રહ્યા છીએ..." : "એડમિનને વિનંતી મોકલો"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
