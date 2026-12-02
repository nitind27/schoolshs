"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronUp, Clock, UserX } from "lucide-react";
import { useT } from "@/i18n/locale-provider";

type Item = {
  id: string;
  title: string;
  body: string | null;
  createdAt: string;
  href: string | null;
};

function formatCompactDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function DeactivationFeed() {
  const t = useT();
  const [items, setItems] = useState<Item[]>([]);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/notifications?kind=deactivation&take=6")
      .then((response) => (response.ok ? response.json() : null))
      .then((json) => {
        if (cancelled || !Array.isArray(json?.items)) return;
        setItems(json.items);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!items.length) return null;

  const visibleItems = expanded ? items : items.slice(0, 1);

  return (
    <section className="relative overflow-hidden rounded-[1.15rem] border border-amber-300/60 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/60 p-4 shadow-[0_14px_30px_-22px_rgba(180,83,9,0.35)] transition-all hover:border-amber-400/70">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className="h-10 w-10 rounded-xl bg-gradient-to-br from-amber-500 to-rose-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <UserX className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-black text-slate-900 truncate">
                {t("dashboard.deactivationsTitle")}
              </h2>
              <span className="rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-black text-amber-900 tabular-nums">
                {items.length}
              </span>
            </div>
            <p className="text-[11px] font-semibold text-amber-800/80 truncate">
              તાજેતરમાં Inactive / Left કરાયેલા વિદ્યાર્થીની નોંધ
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {items.length > 1 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-white/90 hover:bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 transition-colors"
            >
              {expanded ? (
                <>
                  ઓછું જુઓ <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  +{items.length - 1} વધુ <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          )}
          <Link
            href="/students/inactive"
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-600 to-rose-600 hover:from-amber-700 hover:to-rose-700 text-white px-3.5 py-1.5 text-[11px] font-extrabold shadow-xs transition-all"
          >
            {t("dashboard.deactivationsOpen")}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <ul className="mt-3 space-y-2">
        {visibleItems.map((item) => (
          <li
            key={item.id}
            className="rounded-xl border border-amber-200/70 bg-white/95 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-2xs"
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <span className="mt-1.5 h-2 w-2 rounded-full bg-rose-500 shrink-0" />
              <p className="text-xs sm:text-[13px] font-semibold text-slate-800 leading-snug">
                {item.body || item.title}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-600 tabular-nums shrink-0">
              <Clock className="h-3 w-3 text-slate-400" />
              {formatCompactDate(item.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
