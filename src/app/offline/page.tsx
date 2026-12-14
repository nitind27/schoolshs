"use client";

import Link from "next/link";
import { RefreshCw, WifiOff, Home } from "lucide-react";
import { SchoolLogo } from "@/components/brand/school-logo";
import { useT } from "@/i18n/locale-provider";

export default function OfflinePage() {
  const t = useT();

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-lg">
        <div className="mx-auto mb-4 flex items-center justify-center gap-3">
          <SchoolLogo size="md" />
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600 border border-amber-200">
            <WifiOff className="h-5 w-5" />
          </span>
        </div>

        <h1 className="text-xl font-bold text-slate-900">
          {t("pwa.offlineTitle")}
        </h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          {t("pwa.offlineDesc")}
        </p>

        <div className="mt-6 flex flex-col sm:flex-row gap-2.5 justify-center">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            {t("pwa.retry")}
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Home className="h-4 w-4" />
            {t("common.backToHome")}
          </Link>
        </div>
      </div>
    </div>
  );
}
