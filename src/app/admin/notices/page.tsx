"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BellRing,
  Building2,
  CheckCircle2,
  ChevronDown,
  Eye,
  GraduationCap,
  ImagePlus,
  Loader2,
  Megaphone,
  Pin,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageLoader } from "@/components/ui/loader";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type SchoolOption = {
  id: string;
  name: string;
  code: string;
  udiseCode: string | null;
  district: string | null;
  taluka: string | null;
  isActive: boolean;
};

type SentNotice = {
  id: string;
  noticeId: string;
  title: string;
  body: string;
  imageUrl: string | null;
  audience: string;
  targetAll: boolean;
  schools: Array<{ id: string; name: string; code: string; recipients: number }>;
  priority: string;
  category: string;
  showPopup: boolean;
  pinned: boolean;
  expiresAt: string | null;
  sentCount: number;
  readCount: number;
  popupSeenCount: number;
  createdByName: string | null;
  createdAt: string;
};

type AudienceKey = "all" | "admins" | "staff" | "students";
type PriorityKey = "normal" | "important" | "urgent";

const AUDIENCES: Array<{
  key: AudienceKey;
  label: string;
  desc: string;
  icon: typeof Users;
  cls: string;
}> = [
  { key: "all", label: "બધા (All)", desc: "Admin + Staff + Students", icon: Users, cls: "border-violet-300 bg-violet-50 text-violet-900" },
  { key: "admins", label: "શાળા Admin", desc: "ફક્ત School Admin", icon: ShieldCheck, cls: "border-sky-300 bg-sky-50 text-sky-900" },
  { key: "staff", label: "Staff", desc: "Teacher / Clerk / Supervisor", icon: Smartphone, cls: "border-emerald-300 bg-emerald-50 text-emerald-900" },
  { key: "students", label: "વિદ્યાર્થીઓ", desc: "ફક્ત Students", icon: GraduationCap, cls: "border-amber-300 bg-amber-50 text-amber-900" },
];

const PRIORITIES: Array<{ key: PriorityKey; label: string; cls: string }> = [
  { key: "normal", label: "સામાન્ય", cls: "border-sky-300 bg-sky-50 text-sky-800" },
  { key: "important", label: "મહત્વપૂર્ણ", cls: "border-amber-300 bg-amber-50 text-amber-800" },
  { key: "urgent", label: "અર્જન્ટ", cls: "border-rose-300 bg-rose-50 text-rose-800" },
];

const CATEGORIES = [
  { key: "general", label: "સામાન્ય (General)" },
  { key: "administrative", label: "વહીવટી (Admin)" },
  { key: "meeting", label: "મીટિંગ (Meeting)" },
  { key: "exam", label: "પરીક્ષા (Exam)" },
  { key: "holiday", label: "રજા (Holiday)" },
  { key: "urgent_alert", label: "અર્જન્ટ એલર્ટ" },
];

function audienceLabel(a: string) {
  return AUDIENCES.find((x) => x.key === a)?.label || a;
}

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleString("en-IN", {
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

export default function AdminSuperNoticesPage() {
  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [notices, setNotices] = useState<SentNotice[]>([]);

  // Compose state
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [audience, setAudience] = useState<AudienceKey>("all");
  const [priority, setPriority] = useState<PriorityKey>("normal");
  const [category, setCategory] = useState("general");
  const [showPopup, setShowPopup] = useState(true);
  const [pinned, setPinned] = useState(false);
  const [expiresAt, setExpiresAt] = useState("");
  const [targetAll, setTargetAll] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [schoolQuery, setSchoolQuery] = useState("");
  const [estimate, setEstimate] = useState<{ schoolCount: number; userCount: number } | null>(null);
  const [sending, setSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/super-notices", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Load failed");
      setSchools(Array.isArray(data.schools) ? data.schools : []);
      setNotices(Array.isArray(data.notices) ? data.notices : []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "નોટિસ લોડ થઈ નથી");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Live recipient estimate
  useEffect(() => {
    const t = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          estimate: "1",
          audience,
          targetAll: targetAll ? "1" : "0",
        });
        if (!targetAll) params.set("schoolIds", Array.from(selectedIds).join(","));
        const res = await fetch(`/api/admin/super-notices?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (res.ok) setEstimate(data.estimate || null);
      } catch {
        /* ignore */
      }
    }, 350);
    return () => window.clearTimeout(t);
  }, [audience, targetAll, selectedIds]);

  const visibleSchools = useMemo(() => {
    const q = schoolQuery.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.udiseCode || "").toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.district || "").toLowerCase().includes(q) ||
        (s.taluka || "").toLowerCase().includes(q),
    );
  }, [schools, schoolQuery]);

  const toggleSchool = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/admin/super-notices/upload", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setImageUrl(data.imageUrl);
      toast.success("ઈમેજ અપલોડ થઈ ગઈ");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  function validate(): string | null {
    if (!title.trim()) return "નોટિસનું શીર્ષક (Title) લખો";
    if (!message.trim() && !imageUrl) return "મેસેજ લખો અથવા ઈમેજ અપલોડ કરો";
    if (!targetAll && selectedIds.size === 0) return "ઓછામાં ઓછી એક શાળા પસંદ કરો";
    return null;
  }

  async function handleSend() {
    setSending(true);
    try {
      const res = await fetch("/api/admin/super-notices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          imageUrl,
          audience,
          priority,
          category,
          showPopup,
          pinned,
          expiresAt: expiresAt || undefined,
          targetAll,
          schoolIds: targetAll ? undefined : Array.from(selectedIds),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Send failed");
      toast.success(
        `નોટિસ ${data.schoolCount} શાળાના ${data.sentCount} યુઝર્સને મોકલાઈ (Web + App)!`,
      );
      setConfirmOpen(false);
      setTitle("");
      setMessage("");
      setImageUrl(null);
      setPinned(false);
      setExpiresAt("");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "મોકલવામાં ભૂલ થઈ");
    } finally {
      setSending(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/admin/super-notices?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed");
      toast.success(`નોટિસ કાઢી નાખી (${data.deletedCopies} કોપી પણ દૂર થઈ)`);
      setDeleteId(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  }

  const totalSent = notices.reduce((s, n) => s + n.sentCount, 0);
  const totalRead = notices.reduce((s, n) => s + n.readCount, 0);

  if (loading) return <PageLoader label="નોટિસ લોડ થાય છે..." />;

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#160b33] via-[#2b1154] to-[#4c1d95] p-5 sm:p-7 text-white shadow-xl">
        <div className="absolute -right-10 -top-10 h-44 w-44 rounded-full bg-fuchsia-400/20 blur-2xl" />
        <div className="absolute right-32 -bottom-16 h-40 w-40 rounded-full bg-cyan-400/20 blur-2xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 border border-white/25 shadow-inner">
              <Megaphone className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                બ્રોડકાસ્ટ નોટિસ <span className="text-fuchsia-300">• Broadcast Notice</span>
              </h1>
              <p className="mt-1 max-w-xl text-sm text-violet-100/90">
                બધી શાળાઓ કે પસંદ કરેલી શાળાઓ (UDISE મુજબ) ને એકસાથે નોટિસ મોકલો — Web
                ડેશબોર્ડમાં પોપઅપ + મોબાઈલ એપમાં નોટિફિકેશન તરીકે દેખાશે.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-2xl border border-white/25 bg-white/10 px-3.5 py-2 text-center">
              <span className="block text-lg font-extrabold leading-none">{notices.length}</span>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-violet-200">
                કુલ નોટિસ
              </span>
            </span>
            <span className="rounded-2xl border border-white/25 bg-white/10 px-3.5 py-2 text-center">
              <span className="block text-lg font-extrabold leading-none">{totalSent}</span>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-violet-200">
                મોકલેલા યુઝર્સ
              </span>
            </span>
            <span className="rounded-2xl border border-white/25 bg-white/10 px-3.5 py-2 text-center">
              <span className="block text-lg font-extrabold leading-none">{totalRead}</span>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-violet-200">
                વાંચ્યા
              </span>
            </span>
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        {/* Compose */}
        <Card className="xl:col-span-3 border-violet-200/70 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Send className="h-4.5 w-4.5 text-violet-700" />
              નવી નોટિસ બનાવો
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <Input
              label="શીર્ષક (Title) *"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="દા.ત. આવતીકાલે શાળા બંધ રહેશે"
              maxLength={180}
            />

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                મેસેજ (Message)
              </label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                placeholder="નોટિસનો સંપૂર્ણ મેસેજ અહીં લખો..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-xs outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200"
              />
              <p className="mt-1 text-right text-[11px] text-slate-400">{message.length} અક્ષર</p>
            </div>

            {/* Image upload */}
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                ઈમેજ (વૈકલ્પિક) — Image Upload
              </label>
              {imageUrl ? (
                <div className="relative overflow-hidden rounded-2xl border border-violet-200 bg-slate-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imageUrl} alt="Notice" className="max-h-56 w-full object-contain" />
                  <button
                    type="button"
                    onClick={() => setImageUrl(null)}
                    className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white shadow hover:bg-rose-700"
                  >
                    <X className="h-3 w-3" /> કાઢો
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-violet-300 bg-violet-50/60 px-4 py-6 text-violet-800 transition hover:border-violet-500 hover:bg-violet-50 disabled:opacity-60"
                >
                  {uploading ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <ImagePlus className="h-6 w-6" />
                  )}
                  <span className="text-sm font-bold">
                    {uploading ? "અપલોડ થાય છે..." : "ઈમેજ પસંદ કરવા ક્લિક કરો"}
                  </span>
                  <span className="text-[11px] font-medium text-violet-500">
                    PNG / JPG / WEBP • વધુમાં વધુ 8MB
                  </span>
                </button>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUpload(f);
                  e.target.value = "";
                }}
              />
            </div>

            {/* Priority + category */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                  પ્રાથમિકતા (Priority)
                </label>
                <div className="flex flex-wrap gap-2">
                  {PRIORITIES.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setPriority(p.key)}
                      className={cn(
                        "rounded-full border px-3.5 py-1.5 text-xs font-bold transition",
                        priority === p.key
                          ? p.cls + " ring-2 ring-offset-1 ring-current"
                          : "border-slate-200 bg-white text-slate-500 hover:border-slate-300",
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                  કેટેગરી (Category)
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Audience */}
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                કોને મોકલવું? (Audience)
              </label>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {AUDIENCES.map((a) => {
                  const Icon = a.icon;
                  const active = audience === a.key;
                  return (
                    <button
                      key={a.key}
                      type="button"
                      onClick={() => setAudience(a.key)}
                      className={cn(
                        "rounded-2xl border px-3 py-3 text-left transition",
                        active
                          ? a.cls + " ring-2 ring-violet-400/50"
                          : "border-slate-200 bg-white hover:border-violet-300",
                      )}
                    >
                      <Icon className="h-5 w-5" />
                      <span className="mt-1.5 block text-sm font-extrabold">{a.label}</span>
                      <span className="block text-[11px] font-medium opacity-75">{a.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Options */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={showPopup}
                  onChange={(e) => setShowPopup(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-violet-700"
                />
                <BellRing className="h-4 w-4 text-violet-700" /> પોપઅપ મોડલ બતાવો
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-violet-700"
                />
                <Pin className="h-4 w-4 text-violet-700" /> Pin કરો (ઉપર દેખાશે)
              </label>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                સમાપ્તિ તારીખ
                <input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm outline-none focus:border-violet-500"
                />
              </label>
            </div>

            {/* Target schools */}
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                કઈ શાળાઓને? (Target Schools)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTargetAll(true)}
                  className={cn(
                    "rounded-2xl border px-3 py-3 text-left transition",
                    targetAll
                      ? "border-violet-400 bg-violet-600 text-white shadow-md"
                      : "border-slate-200 bg-white hover:border-violet-300",
                  )}
                >
                  <Building2 className="h-5 w-5" />
                  <span className="mt-1 block text-sm font-extrabold">બધી શાળાઓ (All Schools)</span>
                  <span className={cn("text-[11px]", targetAll ? "text-violet-100" : "text-slate-500")}>
                    પ્લેટફોર્મની દરેક સક્રિય શાળા
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setTargetAll(false)}
                  className={cn(
                    "rounded-2xl border px-3 py-3 text-left transition",
                    !targetAll
                      ? "border-violet-400 bg-violet-600 text-white shadow-md"
                      : "border-slate-200 bg-white hover:border-violet-300",
                  )}
                >
                  <Search className="h-5 w-5" />
                  <span className="mt-1 block text-sm font-extrabold">પસંદગીની શાળાઓ (UDISE)</span>
                  <span className={cn("text-[11px]", !targetAll ? "text-violet-100" : "text-slate-500")}>
                    UDISE કોડથી શોધીને પસંદ કરો
                  </span>
                </button>
              </div>

              {!targetAll && (
                <div className="mt-3 rounded-2xl border border-slate-200">
                  <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
                    <div className="relative min-w-52 flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        value={schoolQuery}
                        onChange={(e) => setSchoolQuery(e.target.value)}
                        placeholder="શાળાનું નામ / UDISE કોડ / જિલ્લો શોધો..."
                        className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedIds(new Set(visibleSchools.map((s) => s.id)))}
                    >
                      બધી પસંદ કરો
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedIds(new Set())}
                    >
                      સાફ કરો
                    </Button>
                    <span className="rounded-full bg-violet-100 px-2.5 py-1 text-xs font-bold text-violet-800">
                      {selectedIds.size} પસંદ
                    </span>
                  </div>
                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                    {visibleSchools.length === 0 ? (
                      <p className="p-4 text-center text-sm text-slate-500">કોઈ શાળા મળી નથી</p>
                    ) : (
                      visibleSchools.map((s) => {
                        const checked = selectedIds.has(s.id);
                        return (
                          <label
                            key={s.id}
                            className={cn(
                              "flex cursor-pointer items-center gap-3 px-3.5 py-2.5 transition",
                              checked ? "bg-violet-50" : "hover:bg-slate-50",
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSchool(s.id)}
                              className="h-4 w-4 shrink-0 accent-violet-700"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-bold text-slate-800">
                                {s.name}
                              </span>
                              <span className="block text-[11px] text-slate-500">
                                {[s.district, s.taluka].filter(Boolean).join(" • ") || "—"}
                              </span>
                            </span>
                            <span className="shrink-0 rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                              {s.udiseCode || s.code}
                            </span>
                            {!s.isActive && (
                              <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                બંધ
                              </span>
                            )}
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Estimate + send */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-3.5 text-white shadow-md">
              <div className="text-sm">
                <p className="font-extrabold">
                  {estimate
                    ? `≈ ${estimate.schoolCount} શાળા • ${estimate.userCount} યુઝર્સને જશે`
                    : "ગણતરી થાય છે..."}
                </p>
                <p className="text-[11px] text-violet-100">
                  Web પોપઅપ + Notification + મોબાઈલ એપ — ત્રણેય જગ્યાએ દેખાશે
                </p>
              </div>
              <Button
                type="button"
                disabled={sending}
                onClick={() => {
                  const err = validate();
                  if (err) toast.error(err);
                  else setConfirmOpen(true);
                }}
                className="bg-white font-extrabold text-violet-800 shadow hover:bg-violet-50"
              >
                <Send className="h-4 w-4" />
                નોટિસ મોકલો
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Live preview */}
        <div className="xl:col-span-2">
          <Card className="sticky top-4 border-slate-200 shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Eye className="h-4.5 w-4.5 text-violet-700" />
                લાઈવ પ્રિવ્યુ (યુઝરને આવું દેખાશે)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mx-auto w-full max-w-80 rounded-[2rem] border-8 border-slate-900 bg-slate-100 shadow-xl">
                <div className="overflow-hidden rounded-[1.6rem] bg-white">
                  <div
                    className={cn(
                      "bg-gradient-to-br p-4 text-white",
                      priority === "urgent"
                        ? "from-rose-700 via-rose-600 to-orange-600"
                        : priority === "important"
                          ? "from-amber-600 via-orange-600 to-amber-700"
                          : "from-[#2b1154] via-[#4c1d95] to-[#0e4a5c]",
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 border border-white/20">
                        <Megaphone className="h-4.5 w-4.5" />
                      </span>
                      <div>
                        <p className="text-[10px] font-bold tracking-wide text-white/85">
                          {priority === "urgent"
                            ? "અર્જન્ટ નોટિસ • URGENT"
                            : priority === "important"
                              ? "મહત્વપૂર્ણ સૂચના • IMPORTANT"
                              : "નોટિસ • NOTICE"}
                        </p>
                        <p className="text-sm font-extrabold leading-snug">
                          {title || "નોટિસનું શીર્ષક અહીં દેખાશે"}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-3 p-4">
                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                      <ShieldCheck className="h-3 w-3" /> Super Admin તરફથી
                    </span>
                    {imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={imageUrl}
                        alt="preview"
                        className="max-h-44 w-full rounded-xl border border-slate-200 object-contain bg-slate-50"
                      />
                    )}
                    <p className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-700">
                      {message || "તમારો મેસેજ અહીં દેખાશે..."}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      મોકલનાર: <strong className="text-slate-600">Super Admin</strong> • અત્યારે
                    </p>
                    <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                      <span className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-600">
                        બધી નોટિસ
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#2b1154] px-2.5 py-1.5 text-[11px] font-bold text-white">
                        <CheckCircle2 className="h-3.5 w-3.5" /> વાંચી લીધું
                      </span>
                    </div>
                  </div>
                </div>
              </div>
              <p className="mt-3 text-center text-xs text-slate-500">
                આ જ ડિઝાઈન Web પોપઅપ અને મોબાઈલ એપ બંનેમાં દેખાશે.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* History */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <BellRing className="h-4.5 w-4.5 text-violet-700" />
            મોકલેલી નોટિસો (ઈતિહાસ)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {notices.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              હજુ સુધી કોઈ બ્રોડકાસ્ટ નોટિસ મોકલી નથી.
            </p>
          ) : (
            notices.map((n) => {
              const readPct = n.sentCount > 0 ? Math.round((n.readCount / n.sentCount) * 100) : 0;
              const expanded = expandedId === n.id;
              return (
                <div key={n.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start gap-3">
                    {n.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={n.imageUrl}
                        alt={n.title}
                        className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                        <Megaphone className="h-6 w-6" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                            n.priority === "urgent"
                              ? "border-rose-200 bg-rose-100 text-rose-800"
                              : n.priority === "important"
                                ? "border-amber-200 bg-amber-100 text-amber-800"
                                : "border-sky-200 bg-sky-100 text-sky-800",
                          )}
                        >
                          {n.priority === "urgent"
                            ? "અર્જન્ટ"
                            : n.priority === "important"
                              ? "મહત્વપૂર્ણ"
                              : "સામાન્ય"}
                        </span>
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                          {audienceLabel(n.audience)}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {n.targetAll ? "બધી શાળાઓ" : `${n.schools.length} શાળાઓ`}
                        </span>
                        {n.pinned && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                            <Pin className="h-2.5 w-2.5" /> Pinned
                          </span>
                        )}
                        {n.expiresAt && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            સમાપ્તિ: {fmtDate(n.expiresAt)}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 truncate text-base font-extrabold text-slate-900">
                        {n.title}
                      </h3>
                      {n.body && (
                        <p className="line-clamp-2 text-sm text-slate-600">{n.body}</p>
                      )}
                      <p className="mt-1 text-[11px] text-slate-400">
                        {fmtDate(n.createdAt)} • {n.createdByName || "Super Admin"}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : n.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          શાળાઓ
                          <ChevronDown
                            className={cn("h-3.5 w-3.5 transition", expanded && "rotate-180")}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteId(n.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> કાઢો
                        </button>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-500">
                        {n.sentCount} ને મોકલાઈ • {n.readCount} વાંચી • {n.popupSeenCount} પોપઅપ જોયું
                      </p>
                      <div className="h-1.5 w-40 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500"
                          style={{ width: `${readPct}%` }}
                        />
                      </div>
                      <p className="text-[10px] font-bold text-violet-700">{readPct}% વંચાઈ</p>
                    </div>
                  </div>
                  {expanded && (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                      {n.schools.length === 0 ? (
                        <span className="text-xs text-slate-500">બધી શાળાઓ</span>
                      ) : (
                        n.schools.map((s) => (
                          <span
                            key={s.id + s.code}
                            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                          >
                            {s.name}
                            <span className="rounded bg-slate-900 px-1 font-mono text-[10px] font-bold text-white">
                              {s.code}
                            </span>
                            <span className="text-violet-700">{s.recipients} યુઝર</span>
                          </span>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Confirm modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="bg-gradient-to-br from-[#2b1154] to-[#4c1d95] p-5 text-white">
              <h2 className="flex items-center gap-2 text-lg font-extrabold">
                <Send className="h-5 w-5" /> નોટિસ મોકલવાની ખાતરી
              </h2>
              <p className="mt-0.5 text-xs text-violet-200">
                એકવાર મોકલ્યા પછી બધા યુઝર્સને તરત દેખાશે.
              </p>
            </div>
            <div className="space-y-2.5 p-5 text-sm">
              <p>
                <span className="font-semibold text-slate-500">શીર્ષક:</span>{" "}
                <strong className="text-slate-900">{title}</strong>
              </p>
              <p>
                <span className="font-semibold text-slate-500">કોને:</span>{" "}
                <strong>{audienceLabel(audience)}</strong>
              </p>
              <p>
                <span className="font-semibold text-slate-500">શાળાઓ:</span>{" "}
                <strong>
                  {targetAll ? "બધી શાળાઓ" : `${selectedIds.size} પસંદ કરેલી શાળાઓ`}
                </strong>
              </p>
              <p>
                <span className="font-semibold text-slate-500">અંદાજ:</span>{" "}
                <strong className="text-violet-800">
                  {estimate ? `${estimate.schoolCount} શાળા • ${estimate.userCount} યુઝર્સ` : "—"}
                </strong>
              </p>
              <p>
                <span className="font-semibold text-slate-500">પોપઅપ:</span>{" "}
                <strong>{showPopup ? "હા, મોડલ પોપઅપ આવશે" : "ના, ફક્ત નોટિફિકેશન"}</strong>
              </p>
              {imageUrl && <p className="font-semibold text-emerald-700">ઈમેજ જોડેલી છે ✓</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 p-4">
              <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
                રદ કરો
              </Button>
              <Button
                type="button"
                disabled={sending}
                onClick={() => void handleSend()}
                className="bg-violet-700 font-bold text-white hover:bg-violet-800"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {sending ? "મોકલાય છે..." : "હા, મોકલો"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {deleteId && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Trash2 className="h-5 w-5 text-rose-600" /> નોટિસ કાઢી નાખવી?
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              આ નોટિસ બધા યુઝર્સના Web + App માંથી પણ દૂર થઈ જશે. આ ક્રિયા પાછી લઈ શકાશે નહીં.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDeleteId(null)}>
                રદ કરો
              </Button>
              <Button
                type="button"
                onClick={() => void handleDelete(deleteId)}
                className="bg-rose-600 font-bold text-white hover:bg-rose-700"
              >
                હા, કાઢી નાખો
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
