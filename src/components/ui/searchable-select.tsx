"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/locale-provider";

export type SearchableOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type SearchableSelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: readonly SearchableOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  searchPlaceholder?: string;
};

function fold(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\u0a80-\u0aff]+/gi, "");
}

export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  className,
  searchPlaceholder,
}: SearchableSelectProps) {
  const t = useT();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);

  const selected = options.find((opt) => opt.value === value);
  const foldedQuery = fold(query);
  const hint = searchPlaceholder || placeholder || t("common.search");

  const filtered = useMemo(() => {
    const usable = options.filter((opt) => !opt.disabled);
    if (!foldedQuery) return usable;
    return usable.filter(
      (opt) => fold(opt.label).includes(foldedQuery) || fold(opt.value).includes(foldedQuery),
    );
  }, [options, foldedQuery]);

  const place = () => {
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 4;
    const spaceBelow = window.innerHeight - rect.bottom - gap - 8;
    const spaceAbove = rect.top - gap - 8;
    const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(140, Math.min(280, openUp ? spaceAbove : spaceBelow));
    const top = openUp ? Math.max(8, rect.top - gap - maxHeight) : rect.bottom + gap;
    setBox({
      top,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 240) - 8)),
      width: Math.min(Math.max(rect.width, 240), window.innerWidth - 16),
      maxHeight,
    });
  };

  useEffect(() => {
    if (!open) return;
    place();
    const onScroll = () => place();
    window.addEventListener("resize", onScroll);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
      setQuery("");
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [foldedQuery, open]);

  useEffect(() => {
    if (!open) return;
    const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    node?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
  };

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setQuery("");
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
      return;
    }
    if (event.key === "Enter" && open) {
      event.preventDefault();
      const hit = filtered[active];
      if (hit) choose(hit.value);
    }
  };

  const menu =
    open && box
      ? createPortal(
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            style={{ top: box.top, left: box.left, width: box.width, maxHeight: box.maxHeight }}
            className="fixed z-[260] overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
          >
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-slate-500">{t("common.noData")}</p>
            ) : (
              filtered.map((opt, index) => {
                const isSelected = opt.value === value;
                const isActive = index === active;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-index={index}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(opt.value)}
                    className={cn(
                      "flex w-full items-center px-3 py-2 text-left text-sm text-slate-800",
                      isActive && "bg-teal-50",
                      isSelected && "font-semibold text-teal-800",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })
            )}
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={rootRef} className="relative min-w-0">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        disabled={disabled}
        value={open ? query : selected?.label || ""}
        placeholder={open ? hint : placeholder || hint}
        onFocus={() => {
          if (disabled) return;
          setQuery("");
          setOpen(true);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onKeyDown={onKey}
        className={cn(
          "h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white pl-8 pr-8 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label={hint}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (disabled) return;
          setOpen((v) => {
            if (v) setQuery("");
            return !v;
          });
          inputRef.current?.focus();
        }}
        className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center text-slate-400"
      >
        <ChevronDown className={cn("h-4 w-4 transition", open && "rotate-180")} />
      </button>
      {menu}
    </div>
  );
}
