"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BellRing,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  Megaphone,
  Send,
  Trash2,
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
type NoticeAudience = "all_staff" | "app_teachers" | "all_teachers" | "students" | "all";

type UserNoticeItem = {
  id: string;
  noticeId: string;
  title: string;
  message: string;
  priority: NoticePriority;
  showPopup: boolean;
  popupDismissed: boolean;
  isRead: boolean;
  senderName: string;
  audience: NoticeAudience;
  expiresAt: string | null;
  actionUrl: string | null;
  href: string | null;
  createdAt: string;
};

type SentNoticeSummary = {
  noticeId: string;
  title: string;
  message: string;
  priority: NoticePriority;
  showPopup: boolean;
  audience: NoticeAudience;
  senderName: string;
  expiresAt: string | null;
  actionUrl: string | null;
  createdAt: string;
  totalRecipients: number;
  readCount: number;
  acknowledgedCount: number;
};

type AudienceStats = {
  mobileAppTeachers: number;
  allTeachers: number;
  allStaff: number;
  students: number;
  totalUsers: number;
};

function priorityBadge(priority: NoticePriority) {
  if (priority === "urgent") {
    return "bg-rose-100 text-rose-800 border-rose-200";
  }
  if (priority === "important") {
    return "bg-amber-100 text-amber-800 border-amber-200";
  }
  return "bg-sky-100 text-sky-800 border-sky-200";
}

function priorityLabel(priority: NoticePriority) {
  if (priority === "urgent") return "અર્જન્ટ (Urgent)";
  if (priority === "important") return "મહત્વપૂર્ણ (Important)";
  return "સામાન્ય (Normal)";
}

function audienceLabel(audience: NoticeAudience) {
  switch (audience) {
    case "app_teachers":
      return "એપ વાપરતા શિક્ષકો";
    case "all_teachers":
      return "બધા શિક્ષકો";
    case "all_staff":
      return "બધો સ્ટાફ (શિક્ષકો + ક્લાર્ક + સુપરવાઇઝર)";
    case "students":
      return "બધા વિદ્યાર્થીઓ";
    case "all":
      return "સ્ટાફ + વિદ્યાર્થીઓ (બધા)";
  }
}

export default function NoticesPage() {
  const [loading, setLoading] = useState(true);
  const [canSend, setCanSend] = useState(false);
  const [notices, setNotices] = useState<UserNoticeItem[]>([]);
  const [sentNotices, setSentNotices] = useState<SentNoticeSummary[]>([]);
  const [stats, setStats] = useState<AudienceStats | null>(null);

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [priority, setPriority] = useState<NoticePriority>("important");
  const [audience, setAudience] = useState<NoticeAudience>("all_staff");
  const [showPopup, setShowPopup] = useState(true);
  const [expiresAt, setExpiresAt] = useState("");
  const [actionUrl, setActionUrl] = useState("");
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notices", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setCanSend(Boolean(data.canSend));
      setNotices(data.notices || []);
      setSentNotices(data.sentNotices || []);
      setStats(data.audienceStats || null);
    } catch {
      toast.error("નોટિસ લોડ કરવામાં ભૂલ થઈ");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const sendNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      toast.error("મથાળું અને સંદેશો બંને દાખલ કરો");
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
          audience,
          showPopup,
          expiresAt: expiresAt.trim() || null,
          actionUrl: actionUrl.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send");
      toast.success(`નોટિસ ${data.sentCount} યુઝર્સને સફળતાપૂર્વક મોકલાઈ!`);
      setTitle("");
      setMessage("");
      setExpiresAt("");
      setActionUrl("");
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

  return (
    <PageShell
      title="શાળા નોટિસ અને સ્ટાફ બ્રોડકાસ્ટ"
      subtitle="એપ ખુલતા જ સ્ટાફ/શિક્ષકોને પોપ-અપ મોડલ અને નોટિફિકેશન દ્વારા અગત્યની સૂચના મોકલો"
      breadcrumbs={[
        { label: "ડેશબોર્ડ", href: "/dashboard" },
        { label: "નોટિસ અને મેસેજ" },
      ]}
      icon={<Megaphone className="h-5 w-5" />}
    >
      {loading ? (
        <PageLoader />
      ) : (
        <div className="space-y-6">
          {canSend && (
            <div className="grid gap-5 lg:grid-cols-5">
              {/* Broadcast Form */}
              <Card className="lg:col-span-3 border-[#0f294a]/20 shadow-sm overflow-hidden">
                <CardHeader className="bg-gradient-to-r from-[#091d3a] via-[#0f294a] to-[#0e4a5c] text-white">
                  <CardTitle className="flex items-center gap-2 text-base font-bold">
                    <Send className="h-4 w-4 text-amber-300" />
                    નવી નોટિસ / એપ મેસેજ મોકલો
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 sm:p-5">
                  <form onSubmit={sendNotice} className="space-y-4">
                    <Input
                      label="નોટિસનું મથાળું (Title) *"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="દા.ત. આવતીકાલે સવારે ૧૦ વાગ્યે સ્ટાફ મીટિંગ"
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

                    <div className="grid gap-3 sm:grid-cols-2">
                      <Select
                        label="કોને મોકલવું? (Audience)"
                        value={audience}
                        onChange={(e) => setAudience(e.target.value as NoticeAudience)}
                        options={[
                          {
                            value: "all_staff",
                            label: `બધો સ્ટાફ (${stats?.allStaff ?? 0})`,
                          },
                          {
                            value: "app_teachers",
                            label: `એપ વાપરતા શિક્ષકો (${stats?.mobileAppTeachers ?? 0})`,
                          },
                          {
                            value: "all_teachers",
                            label: `બધા શિક્ષકો (${stats?.allTeachers ?? 0})`,
                          },
                          {
                            value: "students",
                            label: `બધા વિદ્યાર્થીઓ (${stats?.students ?? 0})`,
                          },
                          {
                            value: "all",
                            label: `સ્ટાફ + વિદ્યાર્થીઓ (${stats?.totalUsers ?? 0})`,
                          },
                        ]}
                        hideEmptyOption
                      />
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
                    </div>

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

                    <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showPopup}
                        onChange={(e) => setShowPopup(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[#0f294a]"
                      />
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          એપ / પોર્ટલ ઓપન થાય ત્યારે સ્ટાર્ટઅપ પોપ-અપ મોડલ બતાવો
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          નોટિફિકેશન બેલ ઉપરાંત, એપ ઓપન થતા જ યુઝરને સામે આ નોટિસ પોપ-અપ મોડલમાં દેખાશે.
                        </div>
                      </div>
                    </label>

                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        disabled={sending}
                        className="bg-[#0f294a] text-white hover:bg-[#163a66] font-bold"
                      >
                        {sending ? <Spinner size="sm" /> : <Send className="h-4 w-4" />}
                        નોટિસ મોકલો (Broadcast)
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
                <CardContent className="space-y-3 max-h-[540px] overflow-y-auto">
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
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold",
                                priorityBadge(item.priority),
                              )}
                            >
                              {priorityLabel(item.priority)}
                            </span>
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
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
                          <span>{audienceLabel(item.audience)}</span>
                          <span>·</span>
                          <span className="font-semibold text-emerald-700">
                            વાંચેલ: {item.readCount}/{item.totalRecipients}
                          </span>
                          {item.showPopup && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700 font-semibold">
                              Popup ON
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

          {/* Received Notices Inbox */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <BellRing className="h-4 w-4 text-amber-600" />
                મળેલી શાળા નોટિસો ({notices.length})
              </CardTitle>
              {notices.some((n) => !n.isRead) && (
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
            </CardHeader>
            <CardContent className="space-y-3">
              {notices.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">
                  તમારા માટે કોઈ સક્રિય નોટિસ નથી.
                </p>
              ) : (
                notices.map((n) => (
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
                        {!n.isRead && (
                          <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white">
                            NEW
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-400">
                        {new Date(n.createdAt).toLocaleString("en-IN")}
                      </span>
                    </div>

                    <h3 className="text-base font-extrabold text-slate-900 mt-2">{n.title}</h3>
                    <p className="text-sm text-slate-700 mt-1 whitespace-pre-wrap">{n.message}</p>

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
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </PageShell>
  );
}
