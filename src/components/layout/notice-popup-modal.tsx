"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ExternalLink, Megaphone, Pin, ShieldCheck, UserCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type PopupNotice = {
  id: string;
  noticeId: string;
  title: string;
  message: string;
  priority: "normal" | "important" | "urgent";
  category?: string;
  pinned?: boolean;
  audience?: string;
  senderName: string;
  senderRole?: string;
  imageUrl?: string | null;
  superNotice?: boolean;
  actionUrl: string | null;
  displayDateTime?: string;
  createdAt: string;
};

function categoryLabel(category?: string) {
  switch (category) {
    case "meeting":
      return "મીટિંગ";
    case "exam":
      return "પરીક્ષા";
    case "holiday":
      return "રજા";
    case "urgent_alert":
      return "અર્જન્ટ એલર્ટ";
    case "administrative":
      return "વહીવટી";
    default:
      return "શાળા નોટિસ";
  }
}

export function NoticePopupModal() {
  const [queue, setQueue] = useState<PopupNotice[]>([]);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(() => {
      fetch("/api/notices", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!alive || !d) return;
          const list = Array.isArray(d.popupNotices) ? (d.popupNotices as PopupNotice[]) : [];
          setQueue(list);
        })
        .catch(() => {
          /* ignore */
        });
    }, 150);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, []);

  const current = queue[0] || null;
  if (!current) return null;

  const dismissCurrent = async () => {
    const id = current.id;
    setClosing(true);
    setQueue((prev) => prev.filter((item) => item.id !== id));
    try {
      await fetch("/api/notices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, markRead: true, dismissPopup: true }),
      });
    } finally {
      setClosing(false);
    }
  };

  const priorityUi =
    current.priority === "urgent"
      ? {
          headerCls: "from-rose-700 via-rose-600 to-orange-600",
          badgeCls: "bg-white/20 text-white border-white/30",
          label: "અર્જન્ટ નોટિસ • URGENT",
        }
      : current.priority === "important"
        ? {
            headerCls: "from-amber-600 via-orange-600 to-amber-700",
            badgeCls: "bg-white/20 text-white border-white/30",
            label: "મહત્વપૂર્ણ સૂચના • IMPORTANT",
          }
        : {
            headerCls: "from-[#091d3a] via-[#0f294a] to-[#0e4a5c]",
            badgeCls: "bg-cyan-400/20 text-cyan-100 border-cyan-300/30",
            label: "શાળા નોટિસ • NOTICE",
          };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden animate-fade-in">
        <div
          className={cn(
            "bg-gradient-to-br p-4 sm:p-5 text-white flex items-start justify-between gap-3",
            priorityUi.headerCls,
          )}
        >
          <div className="flex items-start gap-3 min-w-0">
            <span className="h-10 w-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Megaphone className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wide",
                    priorityUi.badgeCls,
                  )}
                >
                  {priorityUi.label}
                  {queue.length > 1 ? ` · 1/${queue.length}` : ""}
                </span>
                <span className="inline-flex items-center rounded-full border border-white/25 bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white">
                  {categoryLabel(current.category)}
                </span>
                {current.audience === "selected_staff" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/30 border border-emerald-200/40 px-2 py-0.5 text-[10px] font-bold text-white">
                    <UserCheck className="h-3 w-3" />
                    ખાસ મેસેજ
                  </span>
                )}
                {current.pinned && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold">
                    <Pin className="h-2.5 w-2.5" />
                    Pinned
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-extrabold mt-1.5 leading-snug">
                {current.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissCurrent}
            disabled={closing}
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white shrink-0"
            aria-label="Close notice"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {current.superNotice && (
            <div className="flex items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-bold text-violet-800">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              આ નોટિસ Super Admin (Platform) તરફથી મોકલવામાં આવી છે
            </div>
          )}
          {current.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={current.imageUrl}
              alt={current.title}
              className="w-full max-h-72 object-contain rounded-xl border border-slate-200 bg-slate-50"
            />
          )}
          {current.message && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
              {current.message}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              મોકલનાર: <strong className="text-slate-700">{current.senderName}</strong>
            </span>
            <span>
              {current.displayDateTime || new Date(current.createdAt).toLocaleString("en-IN")}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <Link href="/notices" onClick={dismissCurrent}>
              <Button type="button" variant="ghost" size="sm" className="text-xs text-[#0f294a]">
                બધી નોટિસ જુઓ
              </Button>
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              {current.actionUrl && (
                <Link href={current.actionUrl} onClick={dismissCurrent}>
                  <Button type="button" variant="outline" size="sm">
                    <ExternalLink className="h-3.5 w-3.5" />
                    લિંક ખોલો
                  </Button>
                </Link>
              )}
              <Button
                type="button"
                size="sm"
                disabled={closing}
                onClick={dismissCurrent}
                className="bg-[#0f294a] text-white hover:bg-[#163a66] font-bold"
              >
                <CheckCircle2 className="h-4 w-4" />
                વાંચી લીધું / બંધ કરો
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
