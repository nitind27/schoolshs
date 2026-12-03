"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCheck,
  Search,
  Pin,
  AlertTriangle,
  Calendar,
  ExternalLink,
  Check,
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

type StudentNoticeItem = {
  id: string;
  noticeId: string;
  title: string;
  message: string;
  priority: "normal" | "important" | "urgent";
  category: string;
  pinned: boolean;
  isRead: boolean;
  senderName: string;
  senderRole: string;
  imageUrl?: string | null;
  superNotice?: boolean;
  expiresAt: string | null;
  actionUrl: string | null;
  href: string | null;
  dateKey: string;
  displayDate: string;
  displayDateTime: string;
};

type DateGroup = {
  dateKey: string;
  displayDate: string;
  count: number;
  unreadCount: number;
};

const CATEGORY_LABELS: Record<string, string> = {
  all: "બધી કેટેગરી",
  general: "સામાન્ય",
  exam: "પરીક્ષા",
  holiday: "રજા",
  meeting: "મીટિંગ",
  urgent_alert: "તાત્કાલિક",
  administrative: "વહીવટી",
};

function todayYmd() {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoYmd(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export default function StudentNoticesPage() {
  const { loading: ctxLoading, error: ctxError } = useStudentData();
  const [notices, setNotices] = useState<StudentNoticeItem[]>([]);
  const [dateGroups, setDateGroups] = useState<DateGroup[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [fetching, setFetching] = useState(true);
  const [busy, setBusy] = useState(false);

  const [preset, setPreset] = useState<"all" | "today" | "7d" | "month" | "custom">("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "unread" | "read">("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const fetchNotices = useCallback(async () => {
    setFetching(true);
    try {
      const sp = new URLSearchParams();
      if (selectedDate) {
        sp.set("date", selectedDate);
      } else if (preset === "today") {
        sp.set("date", todayYmd());
      } else if (preset === "7d") {
        sp.set("from", daysAgoYmd(6));
        sp.set("to", todayYmd());
      } else if (preset === "month") {
        const d = new Date();
        const first = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
        sp.set("from", first);
        sp.set("to", todayYmd());
      } else if (preset === "custom") {
        if (fromDate) sp.set("from", fromDate);
        if (toDate) sp.set("to", toDate);
      }
      if (statusFilter !== "all") sp.set("status", statusFilter);
      if (categoryFilter !== "all") sp.set("category", categoryFilter);
      if (priorityFilter !== "all") sp.set("priority", priorityFilter);
      if (searchQuery.trim()) sp.set("q", searchQuery.trim());

      const res = await fetch(`/api/notices?${sp.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setNotices(json.notices || []);
        setDateGroups(json.dateGroups || []);
        setUnreadCount(json.unreadCount ?? 0);
      }
    } finally {
      setFetching(false);
    }
  }, [
    preset,
    fromDate,
    toDate,
    selectedDate,
    statusFilter,
    categoryFilter,
    priorityFilter,
    searchQuery,
  ]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void fetchNotices();
    }, 0);
    return () => window.clearTimeout(id);
  }, [fetchNotices]);

  const markRead = async (id?: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/notices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id, markRead: true, dismissPopup: true } : { all: true }),
      });
      if (res.ok) {
        await fetchNotices();
      }
    } finally {
      setBusy(false);
    }
  };

  if (ctxLoading) return <StudentLoading />;
  if (ctxError) return <StudentError message={ctxError} />;

  return (
    <div className="space-y-6">
      <StudentPageHeader
        backHref="/student"
        backLabel="ડેશબોર્ડ / Dashboard"
        icon={Bell}
        title="શાળાની સૂચનાઓ / School Notices"
        subtitle={`પરીક્ષા, રજા, શિષ્યવૃત્તિ અને શાળા સંદેશાઓ · ન વંચાયેલી સૂચનાઓ: ${unreadCount}`}
        action={
          unreadCount > 0 ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void markRead()}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-teal-700 disabled:opacity-60"
            >
              <CheckCheck className="h-4 w-4" />
              બધી વંચાયેલ કરો ({unreadCount})
            </button>
          ) : null
        }
      />

      {/* Filter Bar */}
      <StudentSection title="તારીખ અને કેટેગરી મુજબ શોધો / Filters" icon={Calendar}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: "all", label: "બધી તારીખ / All" },
              { id: "today", label: "આજની / Today" },
              { id: "7d", label: "છેલ્લા ૭ દિવસ / 7 Days" },
              { id: "month", label: "આ મહિનો / This Month" },
              { id: "custom", label: "કસ્ટમ તારીખ / Custom" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedDate("");
                  setPreset(p.id as typeof preset);
                }}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-xs font-bold transition",
                  !selectedDate && preset === p.id
                    ? "border-teal-600 bg-teal-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>

          {preset === "custom" && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-slate-600">થી (From):</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-slate-600">સુધી (To):</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="સૂચના શોધો..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-teal-500"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 outline-none focus:border-teal-500"
            >
              <option value="all">બધી સ્થિતિ (All Status)</option>
              <option value="unread">ન વંચાયેલી (Unread Only)</option>
              <option value="read">વંચાયેલી (Read Only)</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 outline-none focus:border-teal-500"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 outline-none focus:border-teal-500"
            >
              <option value="all">બધી પ્રાથમિકતા</option>
              <option value="urgent">તાત્કાલિક (Urgent)</option>
              <option value="important">મહત્વપૂર્ણ (Important)</option>
              <option value="normal">સામાન્ય (Normal)</option>
            </select>
          </div>

          {dateGroups.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] font-bold text-slate-500 mr-1">તારીખ મુજબ:</span>
              {dateGroups.slice(0, 8).map((g) => (
                <button
                  key={g.dateKey}
                  type="button"
                  onClick={() =>
                    setSelectedDate((prev) => (prev === g.dateKey ? "" : g.dateKey))
                  }
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition",
                    selectedDate === g.dateKey
                      ? "border-teal-600 bg-teal-50 text-teal-800"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100",
                  )}
                >
                  {g.displayDate} ({g.count})
                  {g.unreadCount > 0 ? ` · ${g.unreadCount} નવી` : ""}
                </button>
              ))}
            </div>
          )}
        </div>
      </StudentSection>

      {/* Notice List */}
      <StudentSection title={`સૂચના યાદી (${notices.length})`} icon={Bell}>
        {fetching ? (
          <div className="py-10 text-center text-sm text-slate-500">સૂચનાઓ લોડ થઈ રહી છે...</div>
        ) : notices.length === 0 ? (
          <StudentEmptyState
            icon={Bell}
            title="કોઈ સૂચના મળી નથી"
            description="શાળા તરફથી મોકલવામાં આવતી સૂચનાઓ અને પરિપત્રો અહીં દેખાશે."
          />
        ) : (
          <div className="space-y-3.5">
            {notices.map((n) => {
              const targetHref =
                n.actionUrl || (n.href && n.href !== "/notices" ? n.href : null);
              return (
                <div
                  key={n.id}
                  className={cn(
                    "rounded-2xl border p-4 transition",
                    !n.isRead
                      ? "border-teal-300 bg-teal-50/40 shadow-xs"
                      : "border-slate-200 bg-white",
                    n.priority === "urgent" && !n.isRead && "border-rose-300 bg-rose-50/40",
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {!n.isRead && (
                        <span className="h-2.5 w-2.5 rounded-full bg-teal-600" title="Unread" />
                      )}
                      {n.pinned && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          <Pin className="h-3 w-3" /> પિન કરેલ
                        </span>
                      )}
                      {n.priority === "urgent" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                          <AlertTriangle className="h-3 w-3" /> તાત્કાલિક
                        </span>
                      )}
                      {n.priority === "important" && (
                        <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          મહત્વપૂર્ણ
                        </span>
                      )}
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {CATEGORY_LABELS[n.category] || n.category}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-slate-500">
                      {n.displayDateTime}
                    </span>
                  </div>

                  <h3 className="mt-2 text-base font-extrabold text-slate-900">{n.title}</h3>
                  {n.superNotice && (
                    <span className="mt-1.5 inline-flex items-center rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                      Super Admin તરફથી
                    </span>
                  )}
                  {n.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={n.imageUrl}
                      alt={n.title}
                      className="mt-2 w-full max-h-80 object-contain rounded-xl border border-slate-200 bg-slate-50"
                    />
                  )}
                  {n.message && (
                    <p className="mt-1 whitespace-pre-line text-sm text-slate-700 leading-relaxed">
                      {n.message}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
                    <span className="text-xs text-slate-500">
                      મોકલનાર: <strong className="text-slate-700">{n.senderName}</strong>
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {targetHref && (
                        <Link
                          href={targetHref}
                          className="inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 hover:bg-teal-100"
                        >
                          ખોલો <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                      {!n.isRead && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void markRead(n.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                        >
                          <Check className="h-3.5 w-3.5" /> વંચાયું કરો
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </StudentSection>
    </div>
  );
}
