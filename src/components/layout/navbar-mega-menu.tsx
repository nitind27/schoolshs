"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  LayoutGrid,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/locale-provider";
import { REPORTS_CERTS_MEGA_MENU } from "@/lib/nav-mega-menu";
import { hrefToFeature, isFeatureEnabled } from "@/lib/school-features";
import { useSchoolFeatures } from "@/components/school/use-school-features";

const QUICK_FOOTER_HREFS = [
  "/certificates/bonafide",
  "/certificates/lc",
  "/certificates/general-register",
  "/students/board-records/exam-result-sheet",
  "/staff/salary-slip",
  "/id-cards",
] as const;

export function NavbarMegaMenu() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const { features } = useSchoolFeatures();

  const hasAnyLink = !features
    ? true
    : REPORTS_CERTS_MEGA_MENU.some((col) =>
        col.links.some((link) => {
          const key = hrefToFeature(link.href);
          return !key || isFeatureEnabled(features, key);
        }),
      );

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (!open || window.innerWidth >= 1024) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!hasAnyLink) return null;

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="tn-mega-trigger inline-flex items-center"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={t("megaMenu.trigger")}
      >
        <span className="tn-mega-icon">
          <LayoutGrid className="h-3.5 w-3.5" />
        </span>
        <span className="hidden md:inline">{t("megaMenu.trigger")}</span>
        <span className="hidden sm:inline md:hidden">{t("megaMenu.triggerShort")}</span>
        <ChevronDown
          className={cn(
            "hidden sm:block h-3.5 w-3.5 opacity-60 transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <>
          <button
            type="button"
            className="tn-mega-backdrop lg:hidden"
            onClick={() => setOpen(false)}
            aria-label={t("common.cancel")}
          />
          <div
            className="tn-mega-mobile lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label={t("megaMenu.panelTitle")}
          >
            <MegaPanel onNavigate={() => setOpen(false)} showClose />
          </div>

          <div className="tn-mega-desktop hidden lg:block">
            <div className="tn-mega-panel">
              <MegaPanel onNavigate={() => setOpen(false)} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function MegaPanel({
  onNavigate,
  showClose = false,
}: {
  onNavigate: () => void;
  showClose?: boolean;
}) {
  const t = useT();
  const pathname = usePathname();
  const { features } = useSchoolFeatures();
  const [filter, setFilter] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  const enabledColumns = useMemo(
    () =>
      REPORTS_CERTS_MEGA_MENU.map((col) => ({
        ...col,
        links: col.links.filter((link) => {
          if (!features) return true;
          const key = hrefToFeature(link.href);
          return !key || isFeatureEnabled(features, key);
        }),
      })).filter((col) => col.links.length > 0),
    [features],
  );

  const quickChips = useMemo(() => {
    const map = new Map<
      string,
      { href: string; label: string; icon: (typeof REPORTS_CERTS_MEGA_MENU)[number]["icon"] }
    >();
    for (const col of enabledColumns) {
      for (const link of col.links) {
        map.set(link.href, {
          href: link.href,
          label: t(link.labelKey),
          icon: link.icon,
        });
      }
    }
    return QUICK_FOOTER_HREFS.map((href) => map.get(href)).filter(
      (item): item is NonNullable<typeof item> => Boolean(item),
    );
  }, [enabledColumns, t]);

  const filteredColumns = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return enabledColumns;
    return enabledColumns
      .map((col) => ({
        ...col,
        links: col.links.filter((link) => {
          const title = t(link.labelKey).toLowerCase();
          const desc = link.descKey ? t(link.descKey).toLowerCase() : "";
          const colTitle = t(col.titleKey).toLowerCase();
          return (
            title.includes(q) ||
            desc.includes(q) ||
            colTitle.includes(q) ||
            link.href.toLowerCase().includes(q)
          );
        }),
      }))
      .filter((col) => col.links.length > 0);
  }, [enabledColumns, filter, t]);

  if (!enabledColumns.length) {
    return (
      <div className="tn-mega-body p-4 text-sm text-slate-500">
        No report modules enabled for this school.
      </div>
    );
  }

  const primaryHref = enabledColumns[0]?.links[0]?.href ?? "/export";
  const totalLinks = enabledColumns.reduce((sum, c) => sum + c.links.length, 0);

  return (
    <div className="tn-mega-body">
      <header className="tn-mega-head">
        <div className="tn-mega-head-copy">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/12 border border-white/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-300">
              <Sparkles className="h-2.5 w-2.5" />
              {t("megaMenu.triggerShort")} · {totalLinks}
            </span>
          </div>
          <p className="tn-mega-title">{t("megaMenu.panelTitle")}</p>
          <p className="tn-mega-sub">{t("megaMenu.panelSubtitle")}</p>
        </div>

        <div className="tn-mega-head-right">
          {/* Built-in Live Mega Menu Search */}
          <div className="tn-mega-search">
            <Search className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <input
              ref={searchRef}
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="પ્રમાણપત્ર, LC, પગાર, બોર્ડ શોધો..."
              className="tn-mega-search-input"
              aria-label="Filter reports and certificates"
            />
            {filter && (
              <button
                type="button"
                onClick={() => {
                  setFilter("");
                  searchRef.current?.focus();
                }}
                className="text-sky-200 hover:text-white"
                aria-label="Clear filter"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="tn-mega-head-actions">
            <Link href={primaryHref} onClick={onNavigate} className="tn-mega-all">
              {t("megaMenu.viewAll")}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            {showClose ? (
              <button
                type="button"
                onClick={onNavigate}
                className="tn-mega-close"
                aria-label={t("common.cancel")}
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {!filteredColumns.length ? (
        <div className="py-12 px-4 text-center space-y-2 bg-white">
          <p className="text-sm font-bold text-slate-600">
            &ldquo;{filter}&rdquo; માટે કોઈ રિપોર્ટ અથવા પ્રમાણપત્ર મળ્યું નથી
          </p>
          <button
            type="button"
            onClick={() => setFilter("")}
            className="text-xs font-extrabold text-teal-700 hover:underline"
          >
            બધા વિકલ્પો પાછા બતાવો
          </button>
        </div>
      ) : (
        <div className="tn-mega-cols">
          {filteredColumns.map((col) => {
            const ColIcon = col.icon;
            const [featured, ...rest] = col.links;
            const FeatIcon = featured.icon;
            const featActive = pathname === featured.href;

            return (
              <section key={col.id} className="tn-mega-col" data-tone={col.id}>
                <div className="tn-mega-col-head">
                  <span className={cn("tn-mega-col-ico", col.accent)}>
                    <ColIcon className="h-3.5 w-3.5" />
                  </span>
                  <h3>{t(col.titleKey)}</h3>
                  <span className="tn-mega-col-count">{col.links.length}</span>
                </div>

                <Link
                  href={featured.href}
                  onClick={onNavigate}
                  data-active={featActive ? "true" : "false"}
                  className="tn-mega-featured"
                >
                  <span className="tn-mega-featured-ico">
                    <FeatIcon className="h-4 w-4" />
                  </span>
                  <span className="tn-mega-featured-copy">
                    <strong>{t(featured.labelKey)}</strong>
                    {featured.descKey ? <small>{t(featured.descKey)}</small> : null}
                  </span>
                  <ArrowRight className="tn-mega-featured-arrow h-3.5 w-3.5" />
                </Link>

                {rest.length > 0 && (
                  <ul className="tn-mega-list">
                    {rest.map((link) => {
                      const Icon = link.icon;
                      const isActive =
                        pathname === link.href || pathname.startsWith(`${link.href}/`);
                      return (
                        <li key={link.href}>
                          <Link
                            href={link.href}
                            onClick={onNavigate}
                            data-active={isActive ? "true" : "false"}
                            className="tn-mega-link"
                            title={link.descKey ? t(link.descKey) : undefined}
                          >
                            <span className="tn-mega-link-ico">
                              <Icon className="h-3.5 w-3.5" />
                            </span>
                            <span className="tn-mega-link-text">
                              <span>{t(link.labelKey)}</span>
                              {link.descKey ? <small>{t(link.descKey)}</small> : null}
                            </span>
                            {isActive && (
                              <span className="tn-mega-active-dot" title="હાલનું પેજ" />
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Executive Quick-Print Footer Strip */}
      {quickChips.length > 0 && (
        <footer className="tn-mega-foot">
          <div className="tn-mega-foot-chips">
            <span className="tn-mega-foot-label">ઝડપી પ્રિન્ટ:</span>
            {quickChips.map((chip) => (
              <Link
                key={chip.href}
                href={chip.href}
                onClick={onNavigate}
                className={cn(
                  "tn-mega-foot-chip",
                  pathname === chip.href && "tn-mega-foot-chip--active",
                )}
              >
                <chip.icon className="h-3 w-3 shrink-0" />
                <span>{chip.label}</span>
              </Link>
            ))}
          </div>
          <span className="hidden lg:inline-flex items-center text-[10px] font-semibold text-slate-400 shrink-0">
            ESC બંધ કરો
          </span>
        </footer>
      )}
    </div>
  );
}
