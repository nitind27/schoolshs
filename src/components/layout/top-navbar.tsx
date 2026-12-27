"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  Download,
  History,
  Languages,
  LogOut,
  Palette,
  User,
} from "lucide-react";
import { SchoolLogo } from "@/components/brand/school-logo";
import { cn } from "@/lib/utils";
import { useLocale, useT } from "@/i18n/locale-provider";
import { LOCALES, type Locale } from "@/i18n/types";
import { NotificationBell } from "@/components/layout/notification-bell";
import { NavbarChatButton } from "@/components/layout/navbar-chat";
import { NavbarVoiceButton } from "@/components/voice/navbar-voice-button";
import { NavbarLetterheadButton } from "@/components/layout/navbar-letterhead";
import { NavbarMegaMenu } from "@/components/layout/navbar-mega-menu";
import { NavbarGrSearch } from "@/components/layout/navbar-gr-search";
import { usePwaInstall } from "@/components/pwa/pwa-provider";
import { toast } from "@/components/ui/toast";
import { AUTH_CHANGED_EVENT, notifyAuthChanged } from "@/lib/auth-client";
import "./top-navbar.css";

type AuthUser = {
  name: string;
  email?: string;
  role?: string;
  schoolName?: string | null;
};

function roleLabel(role: string | undefined, t: (k: string) => string) {
  if (!role) return "";
  const key = `roles.${role}`;
  const label = t(key);
  return label === key ? role : label;
}

export function TopNavbar({
  profileHref,
  showProfile = true,
  sidebarWidth = 260,
  variant = "default",
}: {
  profileHref?: string;
  showProfile?: boolean;
  sidebarWidth?: number;
  /** Admin control-center chrome (super_admin shell) */
  variant?: "default" | "admin";
}) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const { locale, setLocale } = useLocale();
  const { isStandalone, canShowInstall, promptInstall } = usePwaInstall();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [todayChip, setTodayChip] = useState("");
  const [langOpen, setLangOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tmr = window.setTimeout(() => {
      setTodayChip(
        new Date().toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
        }),
      );
    }, 0);
    return () => window.clearTimeout(tmr);
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () => {
      fetch("/api/auth/me", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => {
          if (alive) setUser(d.user || null);
        })
        .catch(() => {
          if (alive) setUser(null);
        });
    };
    load();
    const onAuth = () => load();
    window.addEventListener(AUTH_CHANGED_EVENT, onAuth);
    return () => {
      alive = false;
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuth);
    };
  }, []);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node;
      if (langRef.current && !langRef.current.contains(target))
        setLangOpen(false);
      if (profileRef.current && !profileRef.current.contains(target))
        setProfileOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const logout = async () => {
    setProfileOpen(false);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      notifyAuthChanged({ role: null, userId: null });
      toast.push({
        title: t("common.logoutSuccess"),
        description: t("common.logoutSuccessDesc"),
        variant: "success",
        duration: 4500,
      });
      await new Promise((r) => setTimeout(r, 280));
    } catch {
      toast.error(t("common.networkError"));
    }
    router.push("/login");
    router.refresh();
  };

  const initial =
    (user?.schoolName || user?.name || "?")
      .trim()
      .charAt(0)
      .toUpperCase() || "?";
  const currentLang = LOCALES.find((l) => l.code === locale);
  const showNotifications = user?.role !== "student";
  const showChat = Boolean(
    user?.role && ["school_admin", "teacher", "clerk"].includes(user.role),
  );
  const showLetterhead = Boolean(
    user?.role && ["school_admin", "clerk"].includes(user.role),
  );
  const showMegaMenu = Boolean(
    user?.role && ["school_admin", "clerk"].includes(user.role),
  );
  const showChangesShortcut = Boolean(
    user?.role && ["school_admin", "clerk", "supervisor"].includes(user.role),
  );
  const showGrSearch = Boolean(
    user?.role && ["school_admin", "teacher", "clerk"].includes(user.role),
  );
  const changesActive = pathname === "/activity/changes";
  const brandTitle = user?.schoolName || t("landing.productName");
  const roleText = roleLabel(user?.role, t);

  const isAdmin = variant === "admin";

  return (
    <header
      className={cn(
        "tn-shell fixed top-0 right-0 z-40",
        isAdmin && "tn-shell--admin",
        "flex items-center gap-2 px-2 sm:gap-3 sm:px-4",
        "pl-[3.25rem] lg:pl-5 left-0 lg:left-[var(--shell-sidebar-w)]",
      )}
      style={{ ["--shell-sidebar-w" as string]: `${sidebarWidth}px` }}
      data-has-search={showGrSearch ? "true" : "false"}
      data-variant={variant}
    >
      <div className="tn-toolbar">
        {/* Brand + Mega Menu + Quick Actions */}
        <div className="tn-shell-left mr-auto flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2.5">
          {!showMegaMenu && (
            <span className="hidden sm:inline-flex">
              <SchoolLogo size="xs" />
            </span>
          )}

          <div className="tn-brand hidden min-w-0 sm:flex">
            <p className="tn-brand-name" title={brandTitle}>
              {isAdmin ? t("admin.shellBrand") : brandTitle}
            </p>
            <div className="tn-brand-meta">
              {roleText ? (
                <>
                  <span className="tn-brand-dot" aria-hidden />
                  <span>{roleText}</span>
                </>
              ) : null}
              {todayChip ? (
                <span className="hidden xl:inline-flex items-center rounded bg-slate-100 px-1.5 py-0.2 text-[9px] font-bold text-slate-600 tracking-normal normal-case">
                  {todayChip}
                </span>
              ) : null}
            </div>
          </div>

          {isAdmin && (
            <span
              className="admin-tn-badge hidden md:inline-flex"
              title={t("admin.shellLiveHint")}
            >
              <span className="admin-tn-badge__dot" aria-hidden />
              {t("admin.shellLive")}
            </span>
          )}

          {showMegaMenu && (
            <>
              <span className="tn-divider hidden sm:block" aria-hidden />
              <NavbarMegaMenu />
            </>
          )}
        </div>

        {/* Center Instant Student / GR Search */}
        {showGrSearch && (
          <NavbarGrSearch
            scope={user?.role === "teacher" ? "teacher" : "school"}
          />
        )}

        {/* Right Tools + Language + Profile */}
        <div className="tn-actions flex shrink-0 items-center gap-1.5 sm:gap-2">
          <div className="tn-tools">
            {showChangesShortcut && (
              <Link
                href="/activity/changes"
                className={cn(
                  "tn-btn",
                  changesActive && "tn-btn--active",
                )}
                data-active={changesActive ? "true" : "false"}
                title={t("changeLog.title")}
                aria-label={t("changeLog.title")}
              >
                <History className="h-[1.05rem] w-[1.05rem]" />
              </Link>
            )}
            {showLetterhead && <NavbarLetterheadButton role={user?.role} />}
            <NavbarVoiceButton role={user?.role} />
            {showChat && <NavbarChatButton role={user?.role} />}
            {showNotifications && <NotificationBell />}
            {canShowInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="tn-btn"
                title={t("pwa.installApp")}
                aria-label={t("pwa.installApp")}
              >
                <Download className="h-[1.05rem] w-[1.05rem]" />
              </button>
            )}
          </div>

          <span className="tn-divider hidden sm:block" aria-hidden />

          <div className="relative" ref={langRef}>
            <button
              type="button"
              onClick={() => {
                setLangOpen((v) => !v);
                setProfileOpen(false);
              }}
              className="tn-btn tn-lang"
              data-active={langOpen ? "true" : "false"}
              aria-label={t("lang.language")}
              aria-expanded={langOpen}
            >
              <Languages className="h-3.5 w-3.5 opacity-70" />
              <span className="hidden sm:inline">
                {currentLang?.nativeLabel || locale.toUpperCase()}
              </span>
              <ChevronDown
                className={cn(
                  "hidden sm:block h-3 w-3 opacity-50 transition-transform",
                  langOpen && "rotate-180",
                )}
              />
            </button>

            {langOpen && (
              <div className="tn-dropdown tn-lang-menu absolute right-0 z-50 mt-2 w-44 rounded-xl p-1.5">
                <p className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {t("lang.language")}
                </p>
                {LOCALES.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => {
                      setLocale(l.code as Locale);
                      setLangOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-colors",
                      locale === l.code
                        ? "bg-teal-50 font-semibold text-teal-900"
                        : "text-slate-700 hover:bg-slate-50",
                    )}
                  >
                    <span>{l.nativeLabel}</span>
                    <span className="text-[10px] font-bold uppercase text-slate-400">
                      {l.code}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => {
                setProfileOpen((v) => !v);
                setLangOpen(false);
              }}
              className="tn-btn tn-profile"
              data-active={profileOpen ? "true" : "false"}
              aria-label={t("accountSettings.myProfile")}
              aria-expanded={profileOpen}
              title={user?.name || user?.schoolName || undefined}
            >
              <span className="tn-avatar">{initial}</span>
            </button>

            {profileOpen && (
              <div className="tn-dropdown tn-profile-menu absolute right-0 z-50 mt-2 w-64 rounded-2xl p-2">
                <div className="mb-1.5 rounded-xl bg-gradient-to-br from-[#08172b] via-[#0f294a] to-[#0d4a5a] px-3 py-2.5 text-white">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-black text-amber-300 border border-white/20">
                      {initial}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-white">
                        {user?.name}
                      </p>
                      <p className="truncate text-[11px] text-sky-200">
                        {user?.email || user?.schoolName}
                      </p>
                    </div>
                  </div>
                  {roleText ? (
                    <span className="mt-2 inline-flex rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                      {roleText}
                    </span>
                  ) : null}
                </div>

                {showProfile && profileHref && (
                  <Link
                    href={profileHref}
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <User className="h-4 w-4 text-slate-400" />
                    {t("accountSettings.myProfile")}
                  </Link>
                )}

                {showChangesShortcut && (
                  <Link
                    href="/activity/changes"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <History className="h-4 w-4 text-teal-600" />
                    {t("changeLog.title")}
                  </Link>
                )}

                {user?.role === "school_admin" && (
                  <Link
                    href="/settings/theme"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <Palette className="h-4 w-4 text-amber-600" />
                    થીમ સેટિંગ્સ
                  </Link>
                )}

                {!isStandalone && (
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      void promptInstall();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium text-emerald-700 transition-colors hover:bg-emerald-50"
                  >
                    <Download className="h-4 w-4 text-emerald-600" />
                    {t("pwa.installApp")}
                  </button>
                )}

                <button
                  type="button"
                  onClick={logout}
                  className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
                >
                  <LogOut className="h-4 w-4" />
                  {t("common.logout")}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
