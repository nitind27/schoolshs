"use client";

import { useCallback, useEffect, useState } from "react";
import {
  PATRAK_FONT_DEFS,
  defaultPatrakFonts,
  resolvePatrakFonts,
  type PatrakFontKey,
  type PatrakFontMap,
} from "@/lib/certificates/patrak-fonts";
import { useLocale, useT } from "@/i18n/locale-provider";

type Props = {
  fonts: Record<PatrakFontKey, number>;
  onChange: (fonts: Record<PatrakFontKey, number>) => void;
};

export function PatrakFontEditor({ fonts, onChange }: Props) {
  const t = useT();
  const { locale } = useLocale();
  const gu = locale === "gu";
  const [open, setOpen] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [schoolCode, setSchoolCode] = useState("");
  const [expectedCode, setExpectedCode] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/certificates/patrak-fonts");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNote(typeof json.error === "string" ? json.error : t("certificates.patrakFontLoadFailed"));
        return;
      }
      setExpectedCode(String(json.schoolCode || ""));
      setSchoolName(String(json.schoolName || ""));
      onChange(resolvePatrakFonts(json.fonts));
      setLoaded(true);
      setNote("");
    } catch {
      setNote(t("certificates.patrakFontLoadFailed"));
    }
  }, [onChange, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const unlock = () => {
    const typed = schoolCode.trim().toLowerCase();
    const expect = expectedCode.trim().toLowerCase();
    if (!expect || typed !== expect) {
      setNote(t("certificates.patrakFontBadCode"));
      setUnlocked(false);
      return;
    }
    setUnlocked(true);
    setNote(t("certificates.patrakFontUnlocked"));
  };

  const step = (key: PatrakFontKey, delta: number) => {
    const def = PATRAK_FONT_DEFS.find((d) => d.key === key)!;
    const next = Math.min(def.max, Math.max(def.min, Math.round((fonts[key] + delta) * 2) / 2));
    onChange({ ...fonts, [key]: next });
    setNote("");
  };

  const resetAll = () => {
    onChange(defaultPatrakFonts());
    setNote("");
  };

  const save = async () => {
    if (!unlocked) {
      setNote(t("certificates.patrakFontNeedUnlock"));
      return;
    }
    setBusy(true);
    setNote("");
    try {
      const payload: PatrakFontMap = {};
      for (const d of PATRAK_FONT_DEFS) {
        if (fonts[d.key] !== d.def) payload[d.key] = fonts[d.key];
      }
      const res = await fetch("/api/certificates/patrak-fonts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fonts: payload, schoolCode }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof json.error === "string" ? json.error : t("certificates.patrakFontSaveFailed"));
      onChange(resolvePatrakFonts(json.fonts));
      setNote(t("certificates.patrakFontSaved"));
    } catch (error) {
      setNote(error instanceof Error ? error.message : t("certificates.patrakFontSaveFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="no-print rounded-xl border border-slate-200 bg-slate-50 p-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <strong className="text-sm text-slate-800">{t("certificates.patrakFontTitle")}</strong>
          <p className="m-0 text-xs text-slate-500">
            {t("certificates.patrakFontHint")}
            {schoolName ? ` · ${schoolName}` : ""}
          </p>
        </div>
        <button
          type="button"
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? t("common.close") : t("certificates.patrakFontOpen")}
        </button>
      </div>

      {open ? (
        <div className="mt-3 space-y-3">
          {!unlocked ? (
            <div className="flex flex-wrap items-end gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <label className="min-w-[12rem] flex-1 text-xs font-medium text-slate-700">
                {t("certificates.patrakFontCodeLabel")}
                <input
                  type="password"
                  autoComplete="off"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
                  value={schoolCode}
                  onChange={(e) => setSchoolCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") unlock();
                  }}
                  placeholder={t("login.schoolCodePlaceholder")}
                />
              </label>
              <button
                type="button"
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
                onClick={unlock}
                disabled={!loaded}
              >
                {t("certificates.patrakFontUnlock")}
              </button>
            </div>
          ) : (
            <p className="m-0 text-xs font-medium text-emerald-700">{t("certificates.patrakFontEditing")}</p>
          )}

          <div className={`grid gap-2 sm:grid-cols-2 ${unlocked ? "" : "pointer-events-none opacity-50"}`}>
            {PATRAK_FONT_DEFS.map((d) => (
              <div
                key={d.key}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2"
              >
                <span className="min-w-0 text-xs font-medium text-slate-700">
                  {gu ? d.labelGu : d.labelEn}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    className="h-8 w-8 rounded-md border border-slate-300 text-sm font-bold"
                    aria-label="Smaller"
                    onClick={() => step(d.key, -0.5)}
                    disabled={fonts[d.key] <= d.min}
                  >
                    A−
                  </button>
                  <span className="w-10 text-center text-sm font-semibold tabular-nums">{fonts[d.key]}</span>
                  <button
                    type="button"
                    className="h-8 w-8 rounded-md border border-slate-300 text-sm font-bold"
                    aria-label="Larger"
                    onClick={() => step(d.key, 0.5)}
                    disabled={fonts[d.key] >= d.max}
                  >
                    A+
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              onClick={() => void save()}
              disabled={!unlocked || busy}
            >
              {busy ? t("certificates.patrakFontSaving") : t("certificates.patrakFontSave")}
            </button>
            <button
              type="button"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 disabled:opacity-50"
              onClick={resetAll}
              disabled={!unlocked || busy}
            >
              {t("certificates.patrakFontReset")}
            </button>
            {note ? <span className="text-xs text-slate-600">{note}</span> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
