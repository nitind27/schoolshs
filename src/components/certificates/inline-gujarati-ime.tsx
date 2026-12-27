"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buildGujaratiDisplay, type GujaratiSuggestion } from "@/lib/gujarati/gujarati-suggestions";
import { fetchGujaratiTranslation } from "@/lib/gujarati/google-translate-client";

type DisplaySug = GujaratiSuggestion & { fromGoogle?: boolean };

const LATIN_CHAR_RE = /^[a-zA-Z.'-]$/;

export function isGujaratiEditableKey(sizeKey: string): boolean {
  return (
    sizeKey.endsWith("Gu") ||
    sizeKey.endsWith("GuLabel") ||
    sizeKey === "dobWords" ||
    sizeKey === "dobDayLabel" ||
    sizeKey === "dobMonthLabel" ||
    sizeKey === "dobYearLabel"
  );
}

/**
 * Floating Gujarati phonetic IME helper for contentEditable spans on certificates.
 * Intercepts Latin typing on Gujarati cells, converts live to Gujarati, and displays word suggestions.
 */
export function useInlineGujaratiIme({
  enabled,
  elRef,
  onChange,
}: {
  enabled: boolean;
  elRef: React.RefObject<HTMLSpanElement | null>;
  onChange: (value: string) => void;
}) {
  const [activeMode, setActiveMode] = useState(false);
  const [latinFull, setLatinFull] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [wordChoices, setWordChoices] = useState<Record<string, number>>({});
  const [wordGuLocked, setWordGuLocked] = useState<Record<string, string>>({});
  const [googleByLatin, setGoogleByLatin] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);

  const prefixGuRef = useRef("");
  const activeModeRef = useRef(false);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const built = useMemo(() => {
    if (!enabled || !activeMode || !latinFull) {
      return { display: "", suggestions: [] as GujaratiSuggestion[], currentLatin: "" };
    }
    return buildGujaratiDisplay(latinFull, selectedIdx, wordChoices, wordGuLocked);
  }, [enabled, activeMode, latinFull, selectedIdx, wordChoices, wordGuLocked]);

  const suggestions = useMemo<DisplaySug[]>(() => {
    if (!built.currentLatin) return [];
    const google = googleByLatin[built.currentLatin.toLowerCase()];
    if (!google) return built.suggestions;
    const rest = built.suggestions.filter((s) => s.gujarati !== google);
    return [{ gujarati: google, latin: built.currentLatin.toLowerCase(), preferred: true, fromGoogle: true }, ...rest];
  }, [built.suggestions, built.currentLatin, googleByLatin]);

  useEffect(() => {
    if (!enabled || !open || !built.currentLatin.trim()) return;
    const word = built.currentLatin.trim();
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchGujaratiTranslation(word).then((gu) => {
        if (!cancelled && gu) {
          setGoogleByLatin((prev) => ({ ...prev, [word.toLowerCase()]: gu }));
        }
      });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled, open, built.currentLatin]);

  const writeToElementAndCommit = useCallback((text: string) => {
    const el = elRef.current;
    if (el) {
      el.textContent = text || "\u00a0";
      try {
        const range = document.createRange();
        const sel = window.getSelection();
        range.selectNodeContents(el);
        range.collapse(false);
        sel?.removeAllRanges();
        sel?.addRange(range);
      } catch {
        // ignore selection failure
      }
    }
    onChangeRef.current(text);
  }, [elRef]);

  const pushDisplay = useCallback(
    (
      nextLatin: string,
      idx: number,
      choices: Record<string, number>,
      locked: Record<string, string>,
    ) => {
      const b = buildGujaratiDisplay(nextLatin, idx, choices, locked);
      const prefix = prefixGuRef.current;
      const combined = prefix ? (b.display ? `${prefix} ${b.display}` : prefix) : b.display;
      writeToElementAndCommit(combined);
    },
    [writeToElementAndCommit],
  );

  const pickSuggestion = useCallback(
    (idx: number) => {
      const sug = suggestions[idx];
      const cur = built.currentLatin;
      if (!sug || !cur) return;
      const key = cur.toLowerCase();
      const nextLocked = { ...wordGuLocked, [key]: sug.gujarati };
      const nextChoices = { ...wordChoices, [key]: idx };
      setSelectedIdx(idx);
      setWordGuLocked(nextLocked);
      setWordChoices(nextChoices);
      setOpen(false);
      pushDisplay(latinFull, idx, nextChoices, nextLocked);
      elRef.current?.focus();
    },
    [suggestions, built.currentLatin, wordGuLocked, wordChoices, latinFull, pushDisplay, elRef],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLSpanElement>): boolean => {
      if (!enabled) return false;

      if (!activeModeRef.current) {
        if (
          e.key.length === 1 &&
          LATIN_CHAR_RE.test(e.key) &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey
        ) {
          e.preventDefault();
          const current = (elRef.current?.textContent || "").replace(/\u00a0/g, " ").trim();
          prefixGuRef.current = current && current !== "-" ? current : "";
          activeModeRef.current = true;
          setActiveMode(true);
          setLatinFull(e.key);
          setSelectedIdx(0);
          setOpen(true);
          pushDisplay(e.key, 0, wordChoices, wordGuLocked);
          return true;
        }
        return false;
      }

      const { key } = e;

      if (open && key >= "1" && key <= "9") {
        const idx = parseInt(key, 10) - 1;
        if (idx < suggestions.length) {
          e.preventDefault();
          pickSuggestion(idx);
          return true;
        }
      }

      if (open && (key === "ArrowDown" || key === "ArrowUp")) {
        e.preventDefault();
        const next =
          key === "ArrowDown"
            ? (selectedIdx + 1) % suggestions.length
            : (selectedIdx - 1 + suggestions.length) % suggestions.length;
        setSelectedIdx(next);
        pushDisplay(latinFull, next, wordChoices, wordGuLocked);
        return true;
      }

      if (key === " " && built.currentLatin) {
        e.preventDefault();
        const chosen = suggestions[selectedIdx];
        const nextChoices = { ...wordChoices };
        const nextLocked = { ...wordGuLocked };
        if (chosen) {
          nextChoices[built.currentLatin.toLowerCase()] = selectedIdx;
          nextLocked[built.currentLatin.toLowerCase()] = chosen.gujarati;
        }
        const nextLatin = `${latinFull.replace(/\s+$/, "")} `;
        setWordChoices(nextChoices);
        setWordGuLocked(nextLocked);
        setLatinFull(nextLatin);
        setSelectedIdx(0);
        setOpen(false);
        pushDisplay(nextLatin, 0, nextChoices, nextLocked);
        return true;
      }

      if (key === "Enter" && open && suggestions.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        pickSuggestion(selectedIdx);
        return true;
      }

      if (key === "Escape") {
        e.preventDefault();
        setOpen(false);
        return true;
      }

      if (key === "Backspace") {
        e.preventDefault();
        const next = latinFull.slice(0, -1);
        if (!next) {
          const prevPrefix = prefixGuRef.current;
          prefixGuRef.current = "";
          activeModeRef.current = false;
          setActiveMode(false);
          setLatinFull("");
          setOpen(false);
          writeToElementAndCommit(prevPrefix);
          return true;
        }
        setLatinFull(next);
        setOpen(true);
        pushDisplay(next, selectedIdx, wordChoices, wordGuLocked);
        return true;
      }

      if (key.length === 1 && LATIN_CHAR_RE.test(key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const next = latinFull + key;
        setLatinFull(next);
        setSelectedIdx(0);
        setOpen(true);
        pushDisplay(next, 0, wordChoices, wordGuLocked);
        return true;
      }

      return false;
    },
    [
      enabled,
      elRef,
      open,
      suggestions,
      selectedIdx,
      latinFull,
      wordChoices,
      wordGuLocked,
      built.currentLatin,
      pickSuggestion,
      pushDisplay,
      writeToElementAndCommit,
    ],
  );

  const resetIme = useCallback(() => {
    activeModeRef.current = false;
    prefixGuRef.current = "";
    setActiveMode(false);
    setLatinFull("");
    setSelectedIdx(0);
    setOpen(false);
  }, []);

  return {
    imeOpen: enabled && activeMode && open && suggestions.length > 0,
    suggestions,
    selectedIdx,
    pickSuggestion,
    handleImeKeyDown: handleKeyDown,
    resetIme,
  };
}

export function InlineGujaratiSuggestionsPopup({
  anchorEl,
  open,
  suggestions,
  selectedIdx,
  onPick,
}: {
  anchorEl: HTMLElement | null;
  open: boolean;
  suggestions: DisplaySug[];
  selectedIdx: number;
  onPick: (index: number) => void;
}) {
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || !anchorEl) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const rect = anchorEl.getBoundingClientRect();
        const top =
          rect.bottom + 4 < window.innerHeight - 150
            ? rect.bottom + 4
            : Math.max(8, rect.top - 160);
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - 260));
        setCoords({ top, left });
      });
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open, anchorEl, suggestions.length]);

  if (!open || !anchorEl || !coords || suggestions.length === 0) return null;

  return (
    <div
      className="no-print fixed z-[90] w-60 rounded-xl border border-blue-200 bg-white shadow-xl overflow-hidden text-left"
      style={{ top: coords.top, left: coords.left }}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className="bg-blue-50 px-2.5 py-1 text-[10px] font-bold text-blue-900 border-b border-blue-100">
        Gujarati Suggestions (Click / 1–9 / Space)
      </div>
      <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
        {suggestions.slice(0, 7).map((s, i) => (
          <button
            key={`${s.gujarati}-${i}`}
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onPick(i);
            }}
            className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
              i === selectedIdx ? "bg-blue-50 text-blue-900 font-semibold" : "hover:bg-slate-50 text-slate-800"
            }`}
          >
            <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-slate-100 text-[10px] font-bold text-slate-500">
              {i + 1}
            </span>
            <span className="flex-1 text-sm font-gujarati">{s.gujarati}</span>
            {s.fromGoogle ? (
              <span className="text-[10px] font-medium text-emerald-700">Google</span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}
