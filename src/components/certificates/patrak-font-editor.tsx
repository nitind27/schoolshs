"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

const SAMPLE: Record<PatrakFontKey, string> = {
  school: "સાર્વજનિક હાઈસ્કુલ",
  title: "માસિક હાજરી પત્રક",
  name: "રાહુલ કુમાર પટેલ",
  nameHdr: "વિદ્યાર્થીનું નામ",
  body: "જાતિ · શ્રેણી · ટેબલ",
  ser: "૧૨",
  gr: "૧૨૩૪",
  dob: "૧૫/૦૭/૨૦૧૦",
  caste: "પટેલ",
  day: "P",
  vhdr: "હાજરી",
  summary: "કુલ હાજરી",
};

const SCROLL_TARGET: Partial<Record<PatrakFontKey, string>> = {
  school: ".patrak-head-school",
  title: ".patrak-title, .patrak-head .patrak-title",
  name: ".patrak-name-cell",
  nameHdr: ".patrak-name-hdr",
  body: ".patrak-reg-left-page tbody td",
  day: ".patrak-day-c",
  summary: ".patrak-summary-row .patrak-name-cell",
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
  const [activeKey, setActiveKey] = useState<PatrakFontKey>("name");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fontsRef = useRef(fonts);
  const unlockedRef = useRef(unlocked);
  const codeRef = useRef(schoolCode);
  fontsRef.current = fonts;
  unlockedRef.current = unlocked;
  codeRef.current = schoolCode;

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

  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, []);

  const persist = useCallback(
    async (nextFonts: Record<PatrakFontKey, number>, code: string) => {
      setBusy(true);
      try {
        const payload: PatrakFontMap = {};
        for (const d of PATRAK_FONT_DEFS) {
          if (nextFonts[d.key] !== d.def) payload[d.key] = nextFonts[d.key];
        }
        const res = await fetch("/api/certificates/patrak-fonts", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fonts: payload, schoolCode: code }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(typeof json.error === "string" ? json.error : t("certificates.patrakFontSaveFailed"));
        }
        onChange(resolvePatrakFonts(json.fonts));
        setNote(t("certificates.patrakFontAutoSaved"));
      } catch (error) {
        setNote(error instanceof Error ? error.message : t("certificates.patrakFontSaveFailed"));
      } finally {
        setBusy(false);
      }
    },
    [onChange, t],
  );

  const queueAutoSave = useCallback(
    (nextFonts: Record<PatrakFontKey, number>) => {
      if (!unlockedRef.current) return;
      const code = codeRef.current.trim();
      if (!code) return;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      setNote(t("certificates.patrakFontSaving"));
      saveTimer.current = setTimeout(() => {
        void persist(nextFonts, code);
      }, 700);
    },
    [persist, t],
  );

  const unlock = () => {
    const typed = schoolCode.trim().toLowerCase();
    const expect = expectedCode.trim().toLowerCase();
    if (!expect || typed !== expect) {
      setNote(t("certificates.patrakFontBadCode"));
      setUnlocked(false);
      return;
    }
    setUnlocked(true);
    setNote(t("certificates.patrakFontUnlockedAuto"));
  };

  const applyFonts = (next: Record<PatrakFontKey, number>) => {
    onChange(next);
    queueAutoSave(next);
  };

  const step = (key: PatrakFontKey, delta: number) => {
    const def = PATRAK_FONT_DEFS.find((d) => d.key === key)!;
    const nextSize = Math.min(def.max, Math.max(def.min, Math.round((fonts[key] + delta) * 2) / 2));
    setActiveKey(key);
    applyFonts({ ...fonts, [key]: nextSize });
  };

  const resetAll = () => {
    applyFonts(defaultPatrakFonts());
  };

  const jumpToPreview = (key: PatrakFontKey) => {
    setActiveKey(key);
    const sel = SCROLL_TARGET[key];
    if (!sel) return;
    const el = document.querySelector(`.patrak-root ${sel}`) as HTMLElement | null;
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("patrak-font-flash");
    window.setTimeout(() => el.classList.remove("patrak-font-flash"), 900);
  };

  if (!open) {
    return (
      <div className="no-print">
        <button
          type="button"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          onClick={() => setOpen(true)}
        >
          {t("certificates.patrakFontOpen")}
        </button>
      </div>
    );
  }

  const activeDef = PATRAK_FONT_DEFS.find((d) => d.key === activeKey)!;

  return (
    <>
      <div className="no-print pointer-events-none fixed inset-x-0 bottom-0 z-[80] flex justify-center p-2 sm:p-3">
        <div className="pointer-events-auto w-full max-w-5xl overflow-hidden rounded-2xl border border-slate-300 bg-white/95 shadow-2xl backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
            <div className="min-w-0">
              <strong className="text-sm text-slate-900">{t("certificates.patrakFontTitle")}</strong>
              <p className="m-0 truncate text-xs text-slate-500">
                {t("certificates.patrakFontLiveHint")}
                {schoolName ? ` · ${schoolName}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">
                {busy ? t("certificates.patrakFontSaving") : note || t("certificates.patrakFontAutoSaveHint")}
              </span>
              <button
                type="button"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm text-slate-700"
                onClick={() => setOpen(false)}
              >
                {t("common.close")}
              </button>
            </div>
          </div>

          {!unlocked ? (
            <div className="flex flex-wrap items-end gap-2 bg-amber-50 px-3 py-3">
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
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white"
                onClick={unlock}
                disabled={!loaded}
              >
                {t("certificates.patrakFontUnlock")}
              </button>
            </div>
          ) : null}

          <div className={`grid gap-3 p-3 lg:grid-cols-[1fr_minmax(220px,280px)] ${unlocked ? "" : "pointer-events-none opacity-50"}`}>
            <div className="max-h-[38vh] space-y-1.5 overflow-y-auto pr-1">
              {PATRAK_FONT_DEFS.map((d) => {
                const active = activeKey === d.key;
                return (
                  <div
                    key={d.key}
                    className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 ${
                      active ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-slate-50"
                    }`}
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left text-xs font-medium text-slate-700"
                      onClick={() => jumpToPreview(d.key)}
                      title={t("certificates.patrakFontJump")}
                    >
                      {gu ? d.labelGu : d.labelEn}
                    </button>
                    <button
                      type="button"
                      className="h-8 w-8 rounded-md border border-slate-300 bg-white text-sm font-bold"
                      aria-label="Smaller"
                      onClick={() => step(d.key, -0.5)}
                      disabled={fonts[d.key] <= d.min}
                    >
                      A−
                    </button>
                    <span className="w-9 text-center text-sm font-semibold tabular-nums">{fonts[d.key]}</span>
                    <button
                      type="button"
                      className="h-8 w-8 rounded-md border border-slate-300 bg-white text-sm font-bold"
                      aria-label="Larger"
                      onClick={() => step(d.key, 0.5)}
                      disabled={fonts[d.key] >= d.max}
                    >
                      A+
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-slate-200 bg-gradient-to-b from-slate-50 to-white p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">{t("certificates.patrakFontLiveSample")}</span>
                <button
                  type="button"
                  className="text-xs font-medium text-blue-700 underline"
                  onClick={() => jumpToPreview(activeKey)}
                >
                  {t("certificates.patrakFontJump")}
                </button>
              </div>
              <div className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-center">
                <div className="mb-1 text-[10px] uppercase tracking-wide text-slate-400">
                  {gu ? activeDef.labelGu : activeDef.labelEn} · {fonts[activeKey]}pt
                </div>
                <div
                  className="font-gujarati font-semibold leading-tight text-slate-900 break-words"
                  style={{ fontSize: `${fonts[activeKey]}pt` }}
                >
                  {SAMPLE[activeKey]}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                  onClick={resetAll}
                  disabled={!unlocked || busy}
                >
                  {t("certificates.patrakFontReset")}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* spacer so sticky dock does not cover page content when open */}
      <div className="no-print h-[min(42vh,320px)]" aria-hidden />

      <style jsx global>{`
        .patrak-font-flash {
          outline: 2px solid #2563eb !important;
          outline-offset: 2px;
          background: #dbeafe !important;
          transition: background 0.3s ease;
        }
      `}</style>
    </>
  );
}
