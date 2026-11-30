"use client";

import { useCallback, useMemo, useState } from "react";
import {
  Languages,
  Upload,
  Download,
  FileSpreadsheet,
  Type,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Sparkles,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";
import {
  GUJARATI_FONT_PROFILES,
  type GujaratiFontProfile,
} from "@/lib/gujarati-font";

type Sample = {
  sheet: string;
  address: string;
  before: string;
  after: string;
};

export default function GujaratiUnicodeToolPage() {
  const t = useT();
  const [profile, setProfile] = useState<GujaratiFontProfile>("terafont");
  const [pasteIn, setPasteIn] = useState("");
  const [pasteOut, setPasteOut] = useState("");
  const [pasteBusy, setPasteBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileBusy, setFileBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<{
    sheets: number;
    scanned: number;
    changed: number;
    samples: Sample[];
    fileName: string;
  } | null>(null);

  const profiles = useMemo(() => GUJARATI_FONT_PROFILES, []);

  const convertPaste = useCallback(async () => {
    setError(null);
    setPasteBusy(true);
    try {
      const res = await fetch("/api/admin/gujarati-unicode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: pasteIn, profile }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Convert failed");
      setPasteOut(data.converted ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Convert failed");
    } finally {
      setPasteBusy(false);
    }
  }, [pasteIn, profile]);

  const convertExcel = useCallback(async () => {
    if (!file) {
      setError(t("admin.guUnicodeNeedFile"));
      return;
    }
    setError(null);
    setFileBusy(true);
    setStats(null);
    try {
      const fd = new FormData();
      fd.set("profile", profile);
      fd.set("file", file);
      const res = await fetch("/api/admin/gujarati-unicode", {
        method: "POST",
        body: fd,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Excel convert failed");
      }
      const sheets = Number(res.headers.get("X-Convert-Sheets") || 0);
      const scanned = Number(res.headers.get("X-Convert-Scanned") || 0);
      const changed = Number(res.headers.get("X-Convert-Changed") || 0);
      let samples: Sample[] = [];
      try {
        samples = JSON.parse(
          decodeURIComponent(res.headers.get("X-Convert-Samples") || "%5B%5D")
        );
      } catch {
        samples = [];
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const outName =
        (file.name || "sheet").replace(/\.xlsx$/i, "") + "-unicode.xlsx";
      a.href = url;
      a.download = outName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStats({ sheets, scanned, changed, samples, fileName: outName });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Excel convert failed");
    } finally {
      setFileBusy(false);
    }
  }, [file, profile, t]);

  const copyOut = async () => {
    if (!pasteOut) return;
    await navigator.clipboard.writeText(pasteOut);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-violet-700">
          <Languages className="h-5 w-5" />
          <span className="text-xs font-semibold uppercase tracking-wide">
            {t("admin.guUnicodeKicker")}
          </span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900">
          {t("admin.guUnicodeTitle")}
        </h1>
        <p className="text-sm text-slate-600 max-w-2xl">
          {t("admin.guUnicodeSubtitle")}
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-600" />
            {t("admin.guUnicodeFont")}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2">
          {profiles.map((p) => {
            const active = profile === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setProfile(p.id)}
                className={cn(
                  "text-left rounded-xl border px-3 py-3 transition-colors",
                  active
                    ? "border-violet-500 bg-violet-50 ring-1 ring-violet-200"
                    : "border-slate-200 hover:border-slate-300 bg-white"
                )}
              >
                <div className="text-sm font-semibold text-slate-900">
                  {p.id === "auto"
                    ? t("admin.guUnicodeProfileAuto")
                    : p.id === "terafont"
                      ? t("admin.guUnicodeProfileTerafont")
                      : p.id === "sugam"
                        ? t("admin.guUnicodeProfileSugam")
                        : t("admin.guUnicodeProfileHarikrishna")}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {p.descriptionEn}
                </div>
              </button>
            );
          })}
        </CardContent>
      </Card>

      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            {t("admin.guUnicodeExcelTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-slate-600">{t("admin.guUnicodeExcelHint")}</p>
          <label
            className={cn(
              "flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 cursor-pointer transition-colors",
              file
                ? "border-emerald-400 bg-emerald-50/50"
                : "border-slate-300 bg-slate-50 hover:border-violet-400 hover:bg-violet-50/40"
            )}
          >
            <Upload className="h-8 w-8 text-slate-400" />
            <span className="text-sm font-medium text-slate-700">
              {file ? file.name : t("admin.guUnicodeDrop")}
            </span>
            <span className="text-xs text-slate-500">
              {t("admin.guUnicodeDropHint")}
            </span>
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setStats(null);
                setError(null);
              }}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={convertExcel}
              disabled={fileBusy || !file}
              className="gap-2"
            >
              {fileBusy ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {fileBusy
                ? t("admin.guUnicodeConverting")
                : t("admin.guUnicodeConvertDownload")}
            </Button>
            {file && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setFile(null);
                  setStats(null);
                }}
              >
                {t("admin.guUnicodeClear")}
              </Button>
            )}
          </div>

          {stats && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
              <div className="flex items-center gap-2 text-emerald-800 text-sm font-semibold">
                <CheckCircle2 className="h-4 w-4" />
                {t("admin.guUnicodeDone", { name: stats.fileName })}
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-white border border-emerald-100 px-2 py-2">
                  <div className="text-lg font-bold text-slate-900">
                    {stats.sheets}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {t("admin.guUnicodeSheets")}
                  </div>
                </div>
                <div className="rounded-lg bg-white border border-emerald-100 px-2 py-2">
                  <div className="text-lg font-bold text-slate-900">
                    {stats.scanned}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {t("admin.guUnicodeScanned")}
                  </div>
                </div>
                <div className="rounded-lg bg-white border border-emerald-100 px-2 py-2">
                  <div className="text-lg font-bold text-emerald-700">
                    {stats.changed}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {t("admin.guUnicodeChanged")}
                  </div>
                </div>
              </div>
              {stats.samples.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-500 border-b">
                        <th className="py-1.5 pr-2">{t("admin.guUnicodeColCell")}</th>
                        <th className="py-1.5 pr-2">{t("admin.guUnicodeColBefore")}</th>
                        <th className="py-1.5">{t("admin.guUnicodeColAfter")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.samples.map((s) => (
                        <tr key={`${s.sheet}-${s.address}`} className="border-b border-emerald-100/80">
                          <td className="py-1.5 pr-2 whitespace-nowrap text-slate-500">
                            {s.sheet}!{s.address}
                          </td>
                          <td className="py-1.5 pr-2 font-mono text-slate-600">
                            {s.before}
                          </td>
                          <td className="py-1.5 font-medium text-slate-900">
                            {s.after}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Type className="h-4 w-4 text-sky-600" />
            {t("admin.guUnicodePasteTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-slate-600">{t("admin.guUnicodePasteHint")}</p>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-slate-500 mb-1 block">
                {t("admin.guUnicodeInput")}
              </label>
              <textarea
                value={pasteIn}
                onChange={(e) => setPasteIn(e.target.value)}
                rows={8}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-violet-300"
                placeholder="U]HZFT / g&jrit) / …"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500 mb-1 block">
                {t("admin.guUnicodeOutput")}
              </label>
              <textarea
                value={pasteOut}
                readOnly
                rows={8}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none"
                style={{ fontFamily: "'Noto Sans Gujarati', Shruti, sans-serif" }}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={convertPaste} disabled={pasteBusy || !pasteIn.trim()} className="gap-2">
              {pasteBusy ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Languages className="h-4 w-4" />
              )}
              {t("admin.guUnicodeConvertText")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="gap-2"
              disabled={!pasteOut}
              onClick={copyOut}
            >
              <Copy className="h-4 w-4" />
              {t("admin.guUnicodeCopy")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <p className="text-xs text-slate-500 leading-relaxed">
        {t("admin.guUnicodeNote")}
      </p>
    </div>
  );
}
