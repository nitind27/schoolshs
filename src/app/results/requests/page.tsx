"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import {
  FileBadge2,
  Printer,
  CheckCircle2,
  PackageCheck,
  Clock,
  XCircle,
  Search,
  Phone,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";

type AdminStudentRequest = {
  id: string;
  title: string;
  body: string;
  kind: "marksheet_print" | "bonafide" | "lc_inquiry" | "profile_correction" | "other";
  kindLabelGu: string;
  kindLabelEn: string;
  status: "pending" | "approved" | "ready" | "delivered" | "rejected";
  statusLabelGu: string;
  studentId: string;
  studentNameEn: string;
  studentNameGu: string;
  grNumber: string;
  standard: string;
  section: string;
  rollNumber: string;
  mobileNumber: string;
  examId: string | null;
  examName: string | null;
  academicYear: string | null;
  reason: string | null;
  adminRemark: string | null;
  handledByName: string | null;
  handledAtDisplay: string | null;
  createdAtDisplay: string;
};

type Counts = {
  total: number;
  pending: number;
  approved: number;
  ready: number;
  delivered: number;
  rejected: number;
};

const STATUS_TABS = [
  { key: "all", label: "બધી" },
  { key: "pending", label: "બાકી (Pending)" },
  { key: "approved", label: "મંજૂર" },
  { key: "ready", label: "તૈયાર છે (Ready)" },
  { key: "delivered", label: "આપી દીધી" },
  { key: "rejected", label: "નામંજૂર" },
] as const;

const KIND_FILTERS = [
  { key: "all", label: "બધા પ્રકાર" },
  { key: "marksheet_print", label: "માર્કશીટ પ્રિન્ટ" },
  { key: "bonafide", label: "બોનાફાઈડ" },
  { key: "lc_inquiry", label: "LC પૂછપરછ" },
  { key: "profile_correction", label: "રેકોર્ડ સુધારો" },
  { key: "other", label: "અન્ય" },
];

function badgeStyle(status: AdminStudentRequest["status"]) {
  if (status === "ready") return "border-emerald-300 bg-emerald-50 text-emerald-800";
  if (status === "approved") return "border-sky-300 bg-sky-50 text-sky-800";
  if (status === "delivered") return "border-teal-300 bg-teal-50 text-teal-800";
  if (status === "rejected") return "border-rose-300 bg-rose-50 text-rose-800";
  return "border-amber-300 bg-amber-50 text-amber-800";
}

export default function AdminStudentRequestsPage() {
  const [requests, setRequests] = useState<AdminStudentRequest[]>([]);
  const [counts, setCounts] = useState<Counts>({
    total: 0,
    pending: 0,
    approved: 0,
    ready: 0,
    delivered: 0,
    rejected: 0,
  });
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [remarks, setRemarks] = useState<Record<string, string>>({});

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (statusFilter !== "all") sp.set("status", statusFilter);
      if (kindFilter !== "all") sp.set("kind", kindFilter);
      if (search.trim()) sp.set("q", search.trim());

      const res = await fetch(`/api/results/requests?${sp.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        setRequests(json.requests || []);
        if (json.counts) setCounts(json.counts);
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, kindFilter, search]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void fetchRequests();
    }, 0);
    return () => window.clearTimeout(id);
  }, [fetchRequests]);

  const updateStatus = async (
    requestId: string,
    nextStatus: AdminStudentRequest["status"],
  ) => {
    setBusyId(requestId);
    try {
      const res = await fetch("/api/results/requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId,
          status: nextStatus,
          adminRemark: remarks[requestId] ?? undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "અપડેટ થઈ શક્યું નથી");
      } else {
        toast.success("વિદ્યાર્થીની વિનંતી અપડેટ થઈ અને વિદ્યાર્થીને નોટિફિકેશન મોકલાયું.");
        await fetchRequests();
      }
    } catch {
      toast.error("નેટવર્ક ખામી");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PageShell
      title="વિદ્યાર્થી માર્કશીટ & ઓફિસ વિનંતીઓ"
      subtitle="વિદ્યાર્થીઓએ મોકલેલી અસલ પ્રિન્ટ માર્કશીટ, બોનાફાઈડ, LC અને સુધારા વિનંતીઓ અહીંથી મંજૂર અને પ્રિન્ટ કરો"
      breadcrumbs={[{ label: "પરિણામ", href: "/results" }, { label: "વિદ્યાર્થી વિનંતીઓ" }]}
      actions={
        <Button
          variant="outline"
          size="sm"
          onClick={() => void fetchRequests()}
          className="gap-1.5"
        >
          <RefreshCw className="h-3.5 w-3.5" /> રિફ્રેશ
        </Button>
      }
    >
      <div className="space-y-5">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: "કુલ વિનંતી", val: counts.total, cls: "border-slate-200 bg-white text-slate-900" },
            { label: "બાકી (Pending)", val: counts.pending, cls: "border-amber-200 bg-amber-50 text-amber-900" },
            { label: "મંજૂર", val: counts.approved, cls: "border-sky-200 bg-sky-50 text-sky-900" },
            { label: "તૈયાર છે", val: counts.ready, cls: "border-emerald-200 bg-emerald-50 text-emerald-900" },
            { label: "આપી દીધી", val: counts.delivered, cls: "border-teal-200 bg-teal-50 text-teal-900" },
          ].map((k) => (
            <div key={k.label} className={cn("rounded-2xl border p-3.5 shadow-2xs", k.cls)}>
              <p className="text-[11px] font-bold opacity-80">{k.label}</p>
              <p className="mt-1 text-2xl font-black">{k.val}</p>
            </div>
          ))}
        </div>

        {/* Filter Bar */}
        <Card>
          <CardContent className="pt-5 space-y-4">
            <div className="flex flex-wrap gap-2">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-xs font-bold transition",
                    statusFilter === tab.key
                      ? "border-teal-600 bg-teal-600 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="વિદ્યાર્થીનું નામ, GR નંબર કે ધોરણ શોધો..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-teal-500"
                />
              </div>
              <select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 outline-none focus:border-teal-500"
              >
                {KIND_FILTERS.map((kf) => (
                  <option key={kf.key} value={kf.key}>
                    {kf.label}
                  </option>
                ))}
              </select>
            </div>
          </CardContent>
        </Card>

        {/* Request List */}
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            વિનંતીઓ લોડ થઈ રહી છે...
          </div>
        ) : requests.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <FileBadge2 className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 font-bold text-slate-700">કોઈ વિદ્યાર્થી વિનંતી મળી નથી</p>
            <p className="mt-1 text-xs text-slate-500">
              જ્યારે કોઈ વિદ્યાર્થી એપ કે વેબ પરથી પ્રિન્ટ માર્કશીટ કે પ્રમાણપત્ર વિનંતી મોકલશે ત્યારે અહીં દેખાશે.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {requests.map((req) => {
              const remarkValue =
                remarks[req.id] !== undefined ? remarks[req.id] : req.adminRemark || "";
              const isBusy = busyId === req.id;
              return (
                <Card key={req.id} className="overflow-hidden border-slate-200">
                  <CardContent className="p-5 space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                            {req.kindLabelGu}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                              badgeStyle(req.status),
                            )}
                          >
                            <Clock className="h-3 w-3" />
                            {req.statusLabelGu}
                          </span>
                        </div>

                        <h3 className="mt-1.5 text-base font-extrabold text-slate-900">
                          {req.studentNameGu || req.studentNameEn}{" "}
                          {req.studentNameGu && req.studentNameEn && req.studentNameGu !== req.studentNameEn
                            ? `(${req.studentNameEn})`
                            : ""}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-600">
                          GR: <strong>{req.grNumber || "—"}</strong> · ધોરણ:{" "}
                          <strong>
                            {req.standard || "—"}-{req.section || "—"}
                          </strong>{" "}
                          · રોલ: <strong>{req.rollNumber || "—"}</strong> · તારીખ:{" "}
                          {req.createdAtDisplay}
                        </p>
                        {req.examName && (
                          <p className="mt-1 text-xs font-bold text-teal-800">
                            પરીક્ષા / વર્ષ: {req.examName}
                            {req.academicYear ? ` (${req.academicYear})` : ""}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {req.mobileNumber && (
                          <a
                            href={`tel:${req.mobileNumber}`}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                          >
                            <Phone className="h-3.5 w-3.5" />
                            {req.mobileNumber}
                          </a>
                        )}
                        {req.examId && (
                          <Link
                            href={`/results/print?examId=${encodeURIComponent(req.examId)}&studentId=${encodeURIComponent(req.studentId)}&mode=particular`}
                            target="_blank"
                          >
                            <Button size="sm" className="gap-1.5 bg-slate-900 text-white hover:bg-slate-800 text-xs">
                              <Printer className="h-3.5 w-3.5" />
                              માર્કશીટ પ્રિન્ટ કરો
                            </Button>
                          </Link>
                        )}
                      </div>
                    </div>

                    {req.reason && (
                      <div className="rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2 text-xs text-slate-700">
                        <strong>વિદ્યાર્થીની નોંધ:</strong> {req.reason}
                      </div>
                    )}

                    <div className="flex flex-col gap-3 pt-2 border-t border-slate-100 lg:flex-row lg:items-center lg:justify-between">
                      <input
                        type="text"
                        value={remarkValue}
                        onChange={(e) =>
                          setRemarks((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="ઓફિસ નોંધ લખો (દા.ત. ઓફિસેથી બપોરે ૨ વાગ્યે મેળવી લો)..."
                        className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-teal-500"
                      />

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void updateStatus(req.id, "approved")}
                          className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> મંજૂર
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void updateStatus(req.id, "ready")}
                          className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                        >
                          <PackageCheck className="h-3.5 w-3.5" /> તૈયાર છે
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void updateStatus(req.id, "delivered")}
                          className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> આપી દીધી
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void updateStatus(req.id, "rejected")}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" /> નામંજૂર
                        </button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </PageShell>
  );
}
