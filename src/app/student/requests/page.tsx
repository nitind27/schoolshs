"use client";

import { useCallback, useEffect, useState } from "react";
import {
  FileBadge2,
  Send,
  Phone,
  CheckCircle2,
  Clock,
  AlertCircle,
  PackageCheck,
  XCircle,
} from "lucide-react";
import {
  useStudentData,
  StudentLoading,
  StudentError,
  StudentPageHeader,
  StudentSection,
  StudentEmptyState,
} from "@/components/student-portal/student-portal-ui";
import { cn } from "@/lib/utils";

type StudentRequestItem = {
  id: string;
  title: string;
  body: string;
  kind: "marksheet_print" | "bonafide" | "lc_inquiry" | "profile_correction" | "other";
  kindLabelGu: string;
  kindLabelEn: string;
  status: "pending" | "approved" | "ready" | "delivered" | "rejected";
  statusLabelGu: string;
  statusLabelEn: string;
  examId: string | null;
  examName: string | null;
  academicYear: string | null;
  reason: string | null;
  adminRemark: string | null;
  handledByName: string | null;
  handledAtDisplay: string | null;
  createdAtDisplay: string;
};

type RequestCounts = {
  total: number;
  pending: number;
  approved: number;
  ready: number;
  delivered: number;
  rejected: number;
};

const KIND_OPTIONS = [
  { key: "marksheet_print", label: "અસલ પ્રિન્ટ માર્કશીટ વિનંતી (Printed Marksheet)" },
  { key: "bonafide", label: "બોનાફાઈડ પ્રમાણપત્ર (Bonafide Certificate)" },
  { key: "lc_inquiry", label: "શાળા છોડ્યાનું પ્રમાણપત્ર / LC પૂછપરછ" },
  { key: "profile_correction", label: "નામ / GR / જન્મ તારીખ સુધારા વિનંતી" },
  { key: "other", label: "અન્ય શાળા ઓફિસ વિનંતી" },
] as const;

function statusClasses(status: StudentRequestItem["status"]) {
  if (status === "ready") return "border-emerald-300 bg-emerald-50 text-emerald-800";
  if (status === "approved") return "border-sky-300 bg-sky-50 text-sky-800";
  if (status === "delivered") return "border-teal-300 bg-teal-50 text-teal-800";
  if (status === "rejected") return "border-rose-300 bg-rose-50 text-rose-800";
  return "border-amber-300 bg-amber-50 text-amber-800";
}

function StatusIcon({ status }: { status: StudentRequestItem["status"] }) {
  if (status === "ready") return <PackageCheck className="h-3.5 w-3.5" />;
  if (status === "approved" || status === "delivered") return <CheckCircle2 className="h-3.5 w-3.5" />;
  if (status === "rejected") return <XCircle className="h-3.5 w-3.5" />;
  return <Clock className="h-3.5 w-3.5" />;
}

export default function StudentRequestsPage() {
  const { student, loading: ctxLoading, error: ctxError } = useStudentData();
  const [requests, setRequests] = useState<StudentRequestItem[]>([]);
  const [counts, setCounts] = useState<RequestCounts | null>(null);
  const [schoolPhone, setSchoolPhone] = useState<string | null>(null);
  const [fetching, setFetching] = useState(true);

  const [kind, setKind] = useState<(typeof KIND_OPTIONS)[number]["key"]>("marksheet_print");
  const [selectedExamId, setSelectedExamId] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadRequests = useCallback(async () => {
    setFetching(true);
    try {
      const res = await fetch("/api/student-portal/requests", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setRequests(json.requests || []);
        setCounts(json.counts || null);
        setSchoolPhone(json.school?.phone || null);
      }
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadRequests();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadRequests]);

  if (ctxLoading) return <StudentLoading />;
  if (ctxError || !student) return <StudentError message={ctxError || "Failed to load"} />;

  const reportCards = (student.reportCards as Array<{
    examId?: string | null;
    standard?: string;
    academicYear?: string;
  }>) || [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const pickedCard = reportCards.find((rc) => rc.examId === selectedExamId);
      const res = await fetch("/api/student-portal/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          examId: kind === "marksheet_print" && selectedExamId ? selectedExamId : undefined,
          examName:
            kind === "marksheet_print" && pickedCard
              ? `Std ${pickedCard.standard || student.standard || ""} (${pickedCard.academicYear || ""})`
              : undefined,
          academicYear: pickedCard?.academicYear || student.financialYear || undefined,
          reason: reason.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "વિનંતી મોકલી શકાઈ નથી." });
      } else {
        setFeedback({
          type: "ok",
          text:
            json.message ||
            "તમારી વિનંતી શાળા એડમિન / ઓફિસને મોકલી દેવામાં આવી છે.",
        });
        setReason("");
        await loadRequests();
      }
    } catch {
      setFeedback({ type: "err", text: "નેટવર્ક ખામી: વિનંતી મોકલી શકાઈ નથી." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl pb-10">
      <StudentPageHeader
        backHref="/student"
        backLabel="ડેશબોર્ડ / Dashboard"
        icon={FileBadge2}
        title="માર્કશીટ & ઓફિસ વિનંતી / Student Requests"
        subtitle="અસલ પ્રિન્ટ માર્કશીટ, બોનાફાઈડ, LC અથવા રેકોર્ડ સુધારા માટે શાળા એડમિનને ઓનલાઈન વિનંતી મોકલો"
        action={
          schoolPhone ? (
            <a
              href={`tel:${schoolPhone}`}
              className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-xs font-bold text-teal-800 hover:bg-teal-100"
            >
              <Phone className="h-4 w-4" />
              ઓફિસ સંપર્ક: {schoolPhone}
            </a>
          ) : null
        }
      />

      {/* Info Banner */}
      <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-white to-teal-50/70 p-4 text-sm text-slate-700">
        <p className="font-extrabold text-slate-900">
          અગત્યની સૂચના: અસલ પ્રિન્ટ માર્કશીટ માટે શાળા એડમિન / ઓફિસનો સંપર્ક કરો
        </p>
        <p className="mt-1 text-xs text-slate-600">
          જો તમને સહી-સિક્કાવાળી અસલ માર્કશીટ, બોનાફાઈડ કે અન્ય શાળાકીય પ્રમાણપત્ર જોઈએ છે, તો નીચે ફોર્મ ભરીને વિનંતી મોકલો. ઓફિસ તૈયાર કરે એટલે અહીં સ્ટેટસ અપડેટ અને નોટિફિકેશન મળી જશે.
        </p>
      </div>

      {/* Submit Request Form */}
      <StudentSection
        title="નવી વિનંતી મોકલો / New Request"
        description="તમારી વિનંતી સીધી શાળા એડમિન અને ક્લાર્ક પેનલ પર મોકલાશે"
        icon={Send}
      >
        {feedback && (
          <div
            className={cn(
              "mb-4 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold",
              feedback.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700",
            )}
          >
            {feedback.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                વિનંતીનો પ્રકાર / Request Type
              </label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as typeof kind)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-teal-500"
              >
                {KIND_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {kind === "marksheet_print" && reportCards.length > 0 && (
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  કયા પરિણામની માર્કશીટ જોઈએ છે?
                </label>
                <select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-teal-500"
                >
                  <option value="">તાજેતરનું / કોઈપણ પ્રકાશિત પરિણામ</option>
                  {reportCards.map(
                    (rc, i) =>
                      rc.examId && (
                        <option key={`${rc.examId}-${i}`} value={rc.examId}>
                          ધોરણ {rc.standard || student.standard} ({rc.academicYear || "Latest"})
                        </option>
                      ),
                  )}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              કારણ / વિગતવાર નોંધ (Reason / Note)
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="દા.ત. સ્કોલરશીપ ફોર્મ માટે અસલ સહી-સિક્કાવાળી માર્કશીટ જોઈએ છે..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-500"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-teal-700 disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              {submitting ? "મોકલી રહ્યા છીએ..." : "એડમિનને વિનંતી મોકલો / Submit Request"}
            </button>
          </div>
        </form>
      </StudentSection>

      {/* Submitted Requests History */}
      <StudentSection
        title={`મારી મોકલેલ વિનંતીઓ (${counts?.total ?? requests.length})`}
        description="દરેક વિનંતીની હાલની સ્થિતિ અને શાળા ઓફિસની સૂચના"
        icon={FileBadge2}
      >
        {fetching ? (
          <div className="py-10 text-center text-sm text-slate-500">વિનંતીઓ લોડ થઈ રહી છે...</div>
        ) : requests.length === 0 ? (
          <StudentEmptyState
            icon={FileBadge2}
            title="હજી કોઈ વિનંતી મોકલેલ નથી"
            description="ઉપરના ફોર્મથી અસલ માર્કશીટ, બોનાફાઈડ કે અન્ય વિનંતી મોકલી શકો છો."
          />
        ) : (
          <div className="space-y-3">
            {requests.map((req) => (
              <div
                key={req.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-extrabold text-slate-900">{req.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      મોકલેલ તારીખ: {req.createdAtDisplay}
                      {req.academicYear ? ` · ${req.academicYear}` : ""}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold",
                      statusClasses(req.status),
                    )}
                  >
                    <StatusIcon status={req.status} />
                    {req.statusLabelGu}
                  </span>
                </div>

                {req.reason && (
                  <p className="mt-2.5 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700 border border-slate-100">
                    <strong>તમારી નોંધ:</strong> {req.reason}
                  </p>
                )}

                {req.adminRemark && (
                  <p className="mt-2 rounded-xl bg-teal-50/70 px-3 py-2 text-xs text-teal-900 border border-teal-200">
                    <strong>ઓફિસ / એડમિન જવાબ:</strong> {req.adminRemark}
                    {req.handledByName ? ` — (${req.handledByName})` : ""}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </StudentSection>
    </div>
  );
}
