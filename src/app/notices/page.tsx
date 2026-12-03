"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BellRing,
  Calendar,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  FilterX,
  Megaphone,
  MessageSquare,
  Pin,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PageLoader, Spinner } from "@/components/ui/loader";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type NoticePriority = "normal" | "important" | "urgent";
type NoticeAudience =
  | "selected_staff"
  | "all_staff"
  | "app_teachers"
  | "all_teachers"
  | "school_admins"
  | "students"
  | "all";
type NoticeCategory =
  | "general"
  | "meeting"
  | "exam"
  | "holiday"
  | "urgent_alert"
  | "administrative";
type DatePreset = "all" | "today" | "7d" | "30d" | "custom";

type UserNoticeItem = {
  id: string;
  noticeId: string;
  title: string;
  message: string;
  priority: NoticePriority;
  category: NoticeCategory;
  pinned: boolean;
  showPopup: boolean;
  popupDismissed: boolean;
  isRead: boolean;
  senderName: string;
  audience: NoticeAudience;
  targetNames: string[];
  expiresAt: string | null;
  actionUrl: string | null;
  imageUrl?: string | null;
  superNotice?: boolean;
  href: string | null;
  dateKey: string;
  displayDate: string;
  displayDateTime: string;
  createdAt: string;
};

type SentNoticeSummary = {
  noticeId: string;
  title: string;
  message: string;
  priority: NoticePriority;
  category: NoticeCategory;
  pinned: boolean;
  showPopup: boolean;
  audience: NoticeAudience;
  targetNames: string[];
  senderName: string;
  expiresAt: string | null;
  actionUrl: string | null;
  dateKey: string;
  displayDate: string;
  displayDateTime: string;
  createdAt: string;
  totalRecipients: number;
  readCount: number;
  acknowledgedCount: number;
};

type StaffDirectoryItem = {
  id: string;
  name: string;
  email: string;
  role: string;
  designation: string | null;
  hasMobileApp: boolean;
};

type NoticeDateGroup = {
  dateKey: string;
  displayDate: string;
  count: number;
  unreadCount: number;
};

type AudienceStats = {
  mobileAppTeachers: number;
  allTeachers: number;
  allStaff: number;
  students: number;
  totalUsers: number;
};

function priorityBadge(priority: NoticePriority) {
  if (priority === "urgent") return "bg-rose-100 text-rose-800 border-rose-200";
  if (priority === "important") return "bg-amber-100 text-amber-800 border-amber-200";
  return "bg-sky-100 text-sky-800 border-sky-200";
}

function priorityLabel(priority: NoticePriority) {
  if (priority === "urgent") return "અર્જન્ટ (Urgent)";
  if (priority === "important") return "મહત્વપૂર્ણ (Important)";
  return "સામાન્ય (Normal)";
}

function categoryLabel(category: NoticeCategory) {
  switch (category) {
    case "meeting":
      return "મીટિંગ (Meeting)";
    case "exam":
      return "પરીક્ષા (Exam)";
    case "holiday":
      return "રજા (Holiday)";
    case "urgent_alert":
      return "અર્જન્ટ એલર્ટ";
    case "administrative":
      return "વહીવટી (Admin)";
    default:
      return "સામાન્ય (General)";
  }
}

function audienceLabel(audience: NoticeAudience) {
  switch (audience) {
    case "selected_staff":
      return "પસંદ કરેલ ખાસ સ્ટાફ";
    case "app_teachers":
      return "એપ વાપરતા શિક્ષકો";
    case "all_teachers":
      return "બધા શિક્ષકો";
    case "all_staff":
      return "બધો સ્ટાફ";
    case "school_admins":
      return "શાળા એડમિન";
    case "students":
      return "બધા વિદ્યાર્થીઓ";
    case "all":
      return "સ્ટાફ + વિદ્યાર્થીઓ (બધા)";
  }
}

function roleLabelGu(role: string) {
  switch (role) {
    case "school_admin":
      return "પ્રિન્સિપાલ / એડમિન";
    case "supervisor":
      return "સુપરવાઇઝર";
    case "clerk":
      return "ક્લાર્ક";
    default:
      return "શિક્ષક";
  }
}

function istDateOffset(daysOffset: number): string {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000 + daysOffset * 86400000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export default function NoticesPage() {
  const [loading, setLoading] = useState(true);
  const [canSend, setCanSend] = useState(false);
  const [notices, setNotices] = useState<UserNoticeItem[]>([]);
  const [sentNotices, setSentNotices] = useState<SentNoticeSummary[]>([]);
  const [staffDirectory, setStaffDirectory] = useState<StaffDirectoryItem[]>([]);
  const [dateGroups, setDateGroups] = useState<NoticeDateGroup[]>([]);
  const [stats, setStats] = useState<AudienceStats | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [totalActiveCount, setTotalActiveCount] = useState(0);

  // Composer state
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [priority, setPriority] = useState<NoticePriority>("important");
  const [category, setCategory] = useState<NoticeCategory>("general");
  const [audience, setAudience] = useState<NoticeAudience>("all_staff");
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);
  const [staffSearch, setStaffSearch] = useState("");
  const [staffRoleFilter, setStaffRoleFilter] = useState<"all" | "app" | "teacher" | "admin_clerk">("all");
  const [pinned, setPinned] = useState(true);
  const [showPopup, setShowPopup] = useState(true);
  const [expiresAt, setExpiresAt] = useState("");
  const [actionUrl, setActionUrl] = useState("");
  const [sending, setSending] = useState(false);

  // Date-wise & search filters for notices inbox
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [filterPriority, setFilterPriority] = useState<NoticePriority | "all">("all");
  const [filterCategory, setFilterCategory] = useState<NoticeCategory | "all">("all");
  const [filterStatus, setFilterStatus] = useState<"all" | "unread" | "read">("all");
  const [searchQuery, setSearchQuery] = useState("");

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    if (filterPriority !== "all") params.set("priority", filterPriority);
    if (filterCategory !== "all") params.set("category", filterCategory);
    if (filterStatus !== "all") params.set("status", filterStatus);
    if (searchQuery.trim()) params.set("q", searchQuery.trim());
    const str = params.toString();
    return str ? `?${str}` : "";
  }, [fromDate, toDate, filterPriority, filterCategory, filterStatus, searchQuery]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/notices${queryString}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setCanSend(Boolean(data.canSend));
      setNotices(data.notices || []);
      setSentNotices(data.sentNotices || []);
      setStaffDirectory(data.staffDirectory || []);
      setDateGroups(data.dateGroups || []);
      setStats(data.audienceStats || null);
      setUnreadCount(Number(data.unreadCount || 0));
      setTotalActiveCount(Number(data.totalActiveCount || 0));
    } catch {
      toast.error("નોટિસ લોડ કરવામાં ભૂલ થઈ");
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const applyPreset = (preset: DatePreset) => {
    setDatePreset(preset);
    if (preset === "all") {
      setFromDate("");
      setToDate("");
    } else if (preset === "today") {
      const today = istDateOffset(0);
      setFromDate(today);
      setToDate(today);
    } else if (preset === "7d") {
      setFromDate(istDateOffset(-6));
      setToDate(istDateOffset(0));
    } else if (preset === "30d") {
      setFromDate(istDateOffset(-29));
      setToDate(istDateOffset(0));
    }
  };

  const resetFilters = () => {
    setDatePreset("all");
    setFromDate("");
    setToDate("");
    setFilterPriority("all");
    setFilterCategory("all");
    setFilterStatus("all");
    setSearchQuery("");
  };

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staffDirectory.filter((s) => {
      if (staffRoleFilter === "app" && !s.hasMobileApp) return false;
      if (staffRoleFilter === "teacher" && s.role !== "teacher") return false;
      if (
        staffRoleFilter === "admin_clerk" &&
        !["school_admin", "supervisor", "clerk"].includes(s.role)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.designation || "").toLowerCase().includes(q)
      );
    });
  }, [staffDirectory, staffSearch, staffRoleFilter]);

  const toggleStaff = (id: string) => {
    setSelectedStaffIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const sendNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      toast.error("મથાળું અને સંદેશો બંને દાખલ કરો");
      return;
    }
    if (audience === "selected_staff" && selectedStaffIds.length === 0) {
      toast.error("ઓછામાં ઓછો એક સ્ટાફ સભ્ય પસંદ કરો");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/notices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          priority,
          category,
          pinned,
          audience,
          targetUserIds: audience === "selected_staff" ? selectedStaffIds : undefined,
          showPopup,
          expiresAt: expiresAt.trim() || null,
          actionUrl: actionUrl.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send");
      toast.success(`નોટિસ ${data.sentCount} યુઝર્સને મોકલાઈ (Notification + App Modal)!`);
      setTitle("");
      setMessage("");
      setExpiresAt("");
      setActionUrl("");
      setShowPopup(true);
      setPinned(true);
      if (audience === "selected_staff") {
        setSelectedStaffIds([]);
      }
      await load();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "મોકલવામાં ભૂલ થઈ");
    } finally {
      setSending(false);
    }
  };

  const markNoticeRead = async (id?: string, all = false) => {
    try {
      const res = await fetch("/api/notices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(all ? { all: true } : { id }),
      });
      if (res.ok) await load();
    } catch {
      /* ignore */
    }
  };

  const removeBroadcast = async (noticeId: string) => {
    if (!window.confirm("શું આ નોટિસ બધા યુઝર્સ માટે દૂર કરવી છે?")) return;
    try {
      const res = await fetch(`/api/notices?noticeId=${encodeURIComponent(noticeId)}`, {
        method: "DELETE",
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed");
      toast.success("નોટિસ દૂર કરવામાં આવી");
      await load();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const groupedInbox = useMemo(() => {
    const groups: Array<{
      dateKey: string;
      displayDate: string;
      items: UserNoticeItem[];
    }> = [];
    const byKey = new Map<string, { dateKey: string; displayDate: string; items: UserNoticeItem[] }>();
    for (const item of notices) {
      let bucket = byKey.get(item.dateKey);
      if (!bucket) {
        bucket = { dateKey: item.dateKey, displayDate: item.displayDate, items: [] };
        byKey.set(item.dateKey, bucket);
        groups.push(bucket);
      }
      bucket.items.push(item);
    }
    return groups;
  }, [notices]);

  const hasActiveFilters =
    Boolean(fromDate || toDate || searchQuery.trim()) ||
    filterPriority !== "all" ||
    filterCategory !== "all" ||
    filterStatus !== "all";

  return (
    <PageShell
      title="શાળા નોટિસ અને સ્ટાફ બ્રોડકાસ્ટ"
      subtitle="એપ ખુલતા જ સીધું મોડલ પોપ-અપ અને નોટિફિકેશન દ્વારા ચોક્કસ સ્ટાફ અથવા બધા સ્ટાફને અગત્યની નોટિસ મોકલો"
      breadcrumbs={[
        { label: "ડેશબોર્ડ", href: "/dashboard" },
        { label: "નોટિસ અને મેસેજ" },
      ]}
      icon={<Megaphone className="h-5 w-5" />}
      actions={
        <Link href="/chat">
          <Button type="button" variant="outline" size="sm">
            <MessageSquare className="h-4 w-4" />
            સ્ટાફ ચેટ (અલગ વિભાગ)
          </Button>
        </Link>
      }
    >
      {loading ? (
        <PageLoader />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0f294a]/15 bg-gradient-to-r from-slate-50 via-sky-50/60 to-amber-50/50 px-4 py-3 text-xs text-slate-700">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#0f294a] px-2.5 py-0.5 text-[11px] font-bold text-white">
                <BellRing className="h-3 w-3" />
                Notice Center
              </span>
              <span>
                અહીં મોકલેલી દરેક નોટિસ સીધી <strong>નોટિફિકેશન બેલ</strong> +{" "}
                <strong>એપ ઓપન Startup Modal</strong> + <strong>તારીખ મુજબ નોટિસ પેજ</strong>{" "}
                માં જાય છે (સ્ટાફ ચેટ સંપૂર્ણ અલગ રહેશે).
              </span>
            </div>
            <div className="font-semibold text-[#0f294a]">
              કુલ સક્રિય: {totalActiveCount} · ન વાંચેલ: {unreadCount}
            </div>
          </div>

          {canSend && (
            <div className="grid gap-5 lg:grid-cols-5">
              {/* Broadcast / Particular Staff Composer */}
              <Card className="lg:col-span-3 border-[#0f294a]/20 shadow-sm overflow-hidden">
                <CardHeader className="bg-gradient-to-r from-[#091d3a] via-[#0f294a] to-[#0e4a5c] text-white">
                  <CardTitle className="flex items-center gap-2 text-base font-bold">
                    <Send className="h-4 w-4 text-amber-300" />
                    નવી નોટિસ મોકલો (ખાસ સ્ટાફ / બધો સ્ટાફ)
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 sm:p-5">
                  <form onSubmit={sendNotice} className="space-y-4">
                    <Input
                      label="નોટિસનું મથાળું (Title) *"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="દા.ત. આવતીકાલે સવારે ૧૦ વાગ્યે સ્ટાફ મીટિંગ / પરીક્ષા પેપર સબમિશન"
                    />

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        સંપૂર્ણ સંદેશો (Notice Message) *
                      </label>
                      <textarea
                        rows={4}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="અહીં સ્ટાફ/શિક્ષકો માટે સંપૂર્ણ સૂચના લખો..."
                        className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-[#0f294a] focus:outline-none focus:ring-2 focus:ring-[#0f294a]/15"
                      />
                    </div>

                    {/* Visual Target Selector */}
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-slate-700">
                        કોને મોકલવું? (Target Audience) *
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {(
                          [
                            {
                              value: "all_staff" as const,
                              label: "બધો સ્ટાફ",
                              count: stats?.allStaff ?? 0,
                            },
                            {
                              value: "selected_staff" as const,
                              label: "ખાસ સ્ટાફ પસંદ",
                              count: selectedStaffIds.length || staffDirectory.length,
                            },
                            {
                              value: "app_teachers" as const,
                              label: "એપ શિક્ષકો",
                              count: stats?.mobileAppTeachers ?? 0,
                            },
                            {
                              value: "all_teachers" as const,
                              label: "બધા શિક્ષકો",
                              count: stats?.allTeachers ?? 0,
                            },
                            {
                              value: "students" as const,
                              label: "વિદ્યાર્થીઓ",
                              count: stats?.students ?? 0,
                            },
                            {
                              value: "all" as const,
                              label: "સ્ટાફ + વિદ્યાર્થી",
                              count: stats?.totalUsers ?? 0,
                            },
                          ] as const
                        ).map((opt) => {
                          const active = audience === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setAudience(opt.value)}
                              className={cn(
                                "flex items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-left text-xs font-bold transition-all",
                                active
                                  ? "border-[#0f294a] bg-[#0f294a] text-white shadow-xs"
                                  : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-white",
                              )}
                            >
                              <span className="truncate">{opt.label}</span>
                              <span
                                className={cn(
                                  "rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums shrink-0",
                                  active
                                    ? "bg-white/20 text-white"
                                    : "bg-slate-200/80 text-slate-700",
                                )}
                              >
                                {opt.value === "selected_staff"
                                  ? `${selectedStaffIds.length}/${staffDirectory.length}`
                                  : opt.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <Select
                        label="મહત્વ (Priority)"
                        value={priority}
                        onChange={(e) => setPriority(e.target.value as NoticePriority)}
                        options={[
                          { value: "normal", label: "સામાન્ય (Normal)" },
                          { value: "important", label: "મહત્વપૂર્ણ (Important)" },
                          { value: "urgent", label: "અર્જન્ટ (Urgent Red)" },
                        ]}
                        hideEmptyOption
                      />
                      <Select
                        label="પ્રકાર (Category)"
                        value={category}
                        onChange={(e) => setCategory(e.target.value as NoticeCategory)}
                        options={[
                          { value: "general", label: "સામાન્ય નોટિસ" },
                          { value: "meeting", label: "મીટિંગ (Meeting)" },
                          { value: "exam", label: "પરીક્ષા (Exam)" },
                          { value: "holiday", label: "રજા (Holiday)" },
                          { value: "administrative", label: "વહીવટી કામકાજ" },
                          { value: "urgent_alert", label: "તાત્કાલિક સૂચના" },
                        ]}
                        hideEmptyOption
                      />
                    </div>

                    {/* Particular Staff Picker */}
                    {audience === "selected_staff" && (
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0f294a]">
                            <UserCheck className="h-4 w-4 text-indigo-600" />
                            ચોક્કસ સ્ટાફ પસંદ કરો ({selectedStaffIds.length} પસંદ)
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedStaffIds((prev) =>
                                  Array.from(new Set([...prev, ...filteredStaff.map((s) => s.id)])),
                                )
                              }
                              className="text-[11px] font-semibold text-indigo-700 hover:underline"
                            >
                              બધા પસંદ કરો
                            </button>
                            <span className="text-slate-300">|</span>
                            <button
                              type="button"
                              onClick={() => setSelectedStaffIds([])}
                              className="text-[11px] font-semibold text-slate-600 hover:underline"
                            >
                              ખાલી કરો
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { id: "all" as const, label: "બધા" },
                              { id: "app" as const, label: "Mobile App યુઝર" },
                              { id: "teacher" as const, label: "શિક્ષકો" },
                              { id: "admin_clerk" as const, label: "સુપરવાઇઝર / ક્લાર્ક" },
                            ] as const
                          ).map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setStaffRoleFilter(tab.id)}
                              className={cn(
                                "rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors",
                                staffRoleFilter === tab.id
                                  ? "border-indigo-700 bg-indigo-700 text-white"
                                  : "border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-50",
                              )}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>

                        <div className="relative">
                          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={staffSearch}
                            onChange={(e) => setStaffSearch(e.target.value)}
                            placeholder="નામ, ઈમેલ અથવા હોદ્દો શોધો..."
                            className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-[#0f294a] focus:outline-none"
                          />
                        </div>

                        {selectedStaffIds.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {staffDirectory
                              .filter((s) => selectedStaffIds.includes(s.id))
                              .map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => toggleStaff(s.id)}
                                  className="inline-flex items-center gap-1 rounded-full bg-[#0f294a] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#163a66]"
                                >
                                  <span>{s.name}</span>
                                  <span aria-hidden="true">×</span>
                                </button>
                              ))}
                          </div>
                        )}

                        <div className="max-h-52 overflow-y-auto grid gap-1.5 sm:grid-cols-2 pr-1">
                          {filteredStaff.length === 0 ? (
                            <p className="text-xs text-slate-500 py-3 col-span-2 text-center">
                              કોઈ સ્ટાફ સભ્ય મળ્યો નથી.
                            </p>
                          ) : (
                            filteredStaff.map((staff) => {
                              const checked = selectedStaffIds.includes(staff.id);
                              return (
                                <label
                                  key={staff.id}
                                  className={cn(
                                    "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition-colors",
                                    checked
                                      ? "border-[#0f294a] bg-white shadow-xs"
                                      : "border-slate-200 bg-white/70 hover:bg-white",
                                  )}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleStaff(staff.id)}
                                      className="h-3.5 w-3.5 accent-[#0f294a] shrink-0"
                                    />
                                    <div className="min-w-0">
                                      <div className="font-bold text-slate-900 truncate">
                                        {staff.name}
                                      </div>
                                      <div className="text-[10px] text-slate-500 truncate">
                                        {staff.designation || roleLabelGu(staff.role)}
                                      </div>
                                    </div>
                                  </div>
                                  {staff.hasMobileApp && (
                                    <span
                                      className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 shrink-0"
                                      title="Mobile app active"
                                    >
                                      <Smartphone className="h-2.5 w-2.5" />
                                      App
                                    </span>
                                  )}
                                </label>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <Input
                        label="સમાપ્તિ તારીખ (વૈકલ્પિક)"
                        type="date"
                        value={expiresAt}
                        onChange={(e) => setExpiresAt(e.target.value)}
                      />
                      <Input
                        label="લિંક / પેજ પાથ (વૈકલ્પિક)"
                        value={actionUrl}
                        onChange={(e) => setActionUrl(e.target.value)}
                        placeholder="દા.ત. /results/attendance અથવા /results"
                      />
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <label
                        className={cn(
                          "flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors",
                          showPopup
                            ? "border-amber-300 bg-amber-50/80"
                            : "border-slate-200 bg-slate-50",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={showPopup}
                          onChange={(e) => setShowPopup(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-[#0f294a]"
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            એપ ખુલતા જ Startup પોપ-અપ મોડલ બતાવો
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            એકવાર વાંચી લેશે પછી ફરી પોપ-અપ નહીં આવે, અને નોટિસ પેજમાં સચવાશે.
                          </div>
                        </div>
                      </label>

                      <label
                        className={cn(
                          "flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors",
                          pinned
                            ? "border-indigo-300 bg-indigo-50/70"
                            : "border-slate-200 bg-slate-50",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={pinned}
                          onChange={(e) => setPinned(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-[#0f294a]"
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            મહત્વની નોટિસ તરીકે ઉપર પિન કરો (Pin)
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            નોટિસ યાદીમાં હંમેશા સૌથી ઉપર હાઇલાઇટ થશે.
                          </div>
                        </div>
                      </label>
                    </div>

                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        disabled={sending}
                        className="bg-[#0f294a] text-white hover:bg-[#163a66] font-bold"
                      >
                        {sending ? <Spinner size="sm" /> : <Send className="h-4 w-4" />}
                        નોટિસ મોકલો
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              {/* Sent History */}
              <Card className="lg:col-span-2 border-slate-200 shadow-sm">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Users className="h-4 w-4 text-[#0f294a]" />
                    મોકલેલી નોટિસો ({sentNotices.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 max-h-[620px] overflow-y-auto">
                  {sentNotices.length === 0 ? (
                    <p className="text-sm text-slate-500 py-8 text-center">
                      હજી કોઈ નોટિસ મોકલવામાં આવી નથી.
                    </p>
                  ) : (
                    sentNotices.map((item) => (
                      <div
                        key={item.noticeId}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold",
                                  priorityBadge(item.priority),
                                )}
                              >
                                {priorityLabel(item.priority)}
                              </span>
                              <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                {categoryLabel(item.category)}
                              </span>
                            </div>
                            <h3 className="text-sm font-bold text-slate-900 mt-1 truncate">
                              {item.title}
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeBroadcast(item.noticeId)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Delete notice"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2">{item.message}</p>
                        {item.audience === "selected_staff" && item.targetNames.length > 0 && (
                          <div className="text-[11px] text-indigo-800 bg-indigo-50 rounded-lg px-2 py-1">
                            <strong>સ્ટાફ:</strong> {item.targetNames.slice(0, 4).join(", ")}
                            {item.totalRecipients > 4
                              ? ` +${item.totalRecipients - 4} વધુ`
                              : ""}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
                          <span>{item.displayDate}</span>
                          <span>·</span>
                          <span>{audienceLabel(item.audience)}</span>
                          <span>·</span>
                          <span className="font-semibold text-emerald-700">
                            વાંચેલ: {item.readCount}/{item.totalRecipients}
                          </span>
                          {item.showPopup && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700 font-semibold">
                              મોડલ જોયું: {item.acknowledgedCount}/{item.totalRecipients}
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Received Notices Inbox with Date-wise Filters */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="space-y-3 border-b border-slate-100 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <BellRing className="h-4 w-4 text-amber-600" />
                  શાળા નોટિસ રજિસ્ટર ({notices.length})
                </CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  {hasActiveFilters && (
                    <Button type="button" size="sm" variant="ghost" onClick={resetFilters}>
                      <FilterX className="h-4 w-4" />
                      ફિલ્ટર સાફ કરો
                    </Button>
                  )}
                  {unreadCount > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => markNoticeRead(undefined, true)}
                    >
                      <CheckCheck className="h-4 w-4" />
                      બધી વાંચેલી માર્ક કરો
                    </Button>
                  )}
                </div>
              </div>

              {/* Date-wise Filter Bar */}
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 mr-1">
                    <Calendar className="h-3.5 w-3.5 text-[#0f294a]" />
                    તારીખ ફિલ્ટર:
                  </span>
                  {(
                    [
                      { key: "all", label: "બધી તારીખ" },
                      { key: "today", label: "આજે" },
                      { key: "7d", label: "છેલ્લા 7 દિવસ" },
                      { key: "30d", label: "છેલ્લા 30 દિવસ" },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => applyPreset(p.key)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                        datePreset === p.key
                          ? "border-[#0f294a] bg-[#0f294a] text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                      )}
                    >
                      {p.label}
                    </button>
                  ))}

                  {dateGroups.slice(0, 6).map((dg) => {
                    const active = fromDate === dg.dateKey && toDate === dg.dateKey;
                    return (
                      <button
                        key={dg.dateKey}
                        type="button"
                        onClick={() => {
                          setDatePreset("custom");
                          setFromDate(dg.dateKey);
                          setToDate(dg.dateKey);
                        }}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                          active
                            ? "border-amber-500 bg-amber-50 text-amber-900 font-bold"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100",
                        )}
                      >
                        {dg.displayDate} ({dg.count})
                      </button>
                    );
                  })}
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
                  <Input
                    label="થી તારીખ (From)"
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setDatePreset("custom");
                      setFromDate(e.target.value);
                    }}
                  />
                  <Input
                    label="સુધી તારીખ (To)"
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setDatePreset("custom");
                      setToDate(e.target.value);
                    }}
                  />
                  <Select
                    label="મહત્વ"
                    value={filterPriority}
                    onChange={(e) => setFilterPriority(e.target.value as NoticePriority | "all")}
                    options={[
                      { value: "all", label: "બધા મહત્વ" },
                      { value: "urgent", label: "અર્જન્ટ (Urgent)" },
                      { value: "important", label: "મહત્વપૂર્ણ" },
                      { value: "normal", label: "સામાન્ય" },
                    ]}
                    hideEmptyOption
                  />
                  <Select
                    label="પ્રકાર"
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value as NoticeCategory | "all")}
                    options={[
                      { value: "all", label: "બધા પ્રકાર" },
                      { value: "general", label: "સામાન્ય" },
                      { value: "meeting", label: "મીટિંગ" },
                      { value: "exam", label: "પરીક્ષા" },
                      { value: "holiday", label: "રજા" },
                      { value: "administrative", label: "વહીવટી" },
                      { value: "urgent_alert", label: "તાત્કાલિક" },
                    ]}
                    hideEmptyOption
                  />
                  <Select
                    label="સ્થિતિ"
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value as "all" | "unread" | "read")}
                    options={[
                      { value: "all", label: "બધી નોટિસ" },
                      { value: "unread", label: "માત્ર ન વાંચેલ" },
                      { value: "read", label: "માત્ર વાંચેલ" },
                    ]}
                    hideEmptyOption
                  />
                  <Input
                    label="શોધો"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="મથાળું, મેસેજ, મોકલનાર..."
                  />
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-4 space-y-5">
              {groupedInbox.length === 0 ? (
                <p className="text-sm text-slate-500 py-10 text-center">
                  પસંદ કરેલ તારીખ કે ફિલ્ટર મુજબ કોઈ નોટિસ મળી નથી.
                </p>
              ) : (
                groupedInbox.map((group) => (
                  <div key={group.dateKey} className="space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0f294a] sticky top-0 bg-white/95 py-1">
                      <Calendar className="h-3.5 w-3.5 text-amber-600" />
                      <span>{group.displayDate}</span>
                      <span className="text-[11px] font-normal text-slate-500">
                        ({group.items.length} નોટિસ)
                      </span>
                      <div className="h-px flex-1 bg-slate-200" />
                    </div>

                    <div className="space-y-3">
                      {group.items.map((n) => (
                        <div
                          key={n.id}
                          className={cn(
                            "rounded-2xl border p-4 transition-colors",
                            n.isRead
                              ? "border-slate-200 bg-white"
                              : "border-amber-300 bg-amber-50/40",
                          )}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                                  priorityBadge(n.priority),
                                )}
                              >
                                {priorityLabel(n.priority)}
                              </span>
                              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                                {categoryLabel(n.category)}
                              </span>
                              {n.pinned && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                                  <Pin className="h-3 w-3" />
                                  Pinned
                                </span>
                              )}
                              {n.audience === "selected_staff" && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                  <UserCheck className="h-3 w-3" />
                                  ખાસ મેસેજ
                                </span>
                              )}
                              {!n.isRead && (
                                <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white">
                                  NEW
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-slate-400">{n.displayDateTime}</span>
                          </div>

                          <h3 className="text-base font-extrabold text-slate-900 mt-2">
                            {n.title}
                          </h3>
                          {n.superNotice && (
                            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-800">
                              <ShieldCheck className="h-3 w-3" />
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
                            <p className="text-sm text-slate-700 mt-1 whitespace-pre-wrap">
                              {n.message}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2 border-t border-slate-100 text-xs text-slate-500">
                            <span>મોકલનાર: {n.senderName}</span>
                            <div className="flex items-center gap-2">
                              {n.actionUrl && (
                                <Link href={n.actionUrl}>
                                  <Button type="button" size="sm" variant="outline">
                                    <ExternalLink className="h-3.5 w-3.5" />
                                    ખોલો
                                  </Button>
                                </Link>
                              )}
                              {!n.isRead && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => markNoticeRead(n.id)}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  વાંચી લીધું
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </PageShell>
  );
}
