"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import {
  Download,
  MonitorSmartphone,
  PlusSquare,
  RefreshCw,
  Share,
  WifiOff,
  X,
} from "lucide-react";
import { SchoolLogo } from "@/components/brand/school-logo";
import { toast } from "@/components/ui/toast";
import { useT } from "@/i18n/locale-provider";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

type PwaContextValue = {
  isStandalone: boolean;
  isIOS: boolean;
  isOnline: boolean;
  canPromptInstall: boolean;
  canShowInstall: boolean;
  promptInstall: () => Promise<"accepted" | "dismissed" | "guide">;
  openInstallGuide: () => void;
};

const PwaContext = createContext<PwaContextValue>({
  isStandalone: false,
  isIOS: false,
  isOnline: true,
  canPromptInstall: false,
  canShowInstall: false,
  promptInstall: async () => "guide",
  openInstallGuide: () => {},
});

export function usePwaInstall() {
  return useContext(PwaContext);
}

const DISMISS_KEY = "shs_pwa_banner_dismissed_at";
const DISMISS_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const matchStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: window-controls-overlay)").matches;
  const iosStandalone = Boolean(
    (navigator as Navigator & { standalone?: boolean }).standalone,
  );
  return Boolean(matchStandalone || iosStandalone);
}

function detectIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as Window & { MSStream?: unknown }).MSStream
  );
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [bannerDismissed, setBannerDismissed] = useState(true);
  const [guideOpen, setGuideOpen] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(
    null,
  );
  const [mounted, setMounted] = useState(false);
  const hadOfflineRef = useRef(false);

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      setMounted(true);
      const standalone = detectStandalone();
      const ios = detectIOS();
      setIsStandalone(standalone);
      setIsIOS(ios);
      setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);

      if (standalone) {
        document.documentElement.setAttribute("data-pwa-standalone", "true");
      } else {
        document.documentElement.removeAttribute("data-pwa-standalone");
      }

      try {
        const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || "0");
        setBannerDismissed(
          Boolean(dismissedAt && Date.now() - dismissedAt < DISMISS_TTL_MS),
        );
      } catch {
        setBannerDismissed(false);
      }
    }, 0);

    const media = window.matchMedia?.("(display-mode: standalone)");
    const onDisplayModeChange = () => {
      const nextStandalone = detectStandalone();
      setIsStandalone(nextStandalone);
      if (nextStandalone) {
        document.documentElement.setAttribute("data-pwa-standalone", "true");
        setDeferredPrompt(null);
        setGuideOpen(false);
      } else {
        document.documentElement.removeAttribute("data-pwa-standalone");
      }
    };
    media?.addEventListener?.("change", onDisplayModeChange);

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setGuideOpen(false);
      document.documentElement.setAttribute("data-pwa-standalone", "true");
      toast.success(t("pwa.installedToast"));
    };

    const onOnline = () => {
      setIsOnline(true);
      if (hadOfflineRef.current) {
        hadOfflineRef.current = false;
        toast.success(t("pwa.backOnline"));
      }
    };
    const onOffline = () => {
      hadOfflineRef.current = true;
      setIsOnline(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      window.clearTimeout(initTimer);
      media?.removeEventListener?.("change", onDisplayModeChange);
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [t]);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange,
    );

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => {
        if (registration.waiting) {
          setWaitingWorker(registration.waiting);
        }
        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (
              installing.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              setWaitingWorker(installing);
            }
          });
        });
      })
      .catch(() => {
        // Ignore registration error in unsupported/untrusted contexts
      });

    return () => {
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange,
      );
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<
    "accepted" | "dismissed" | "guide"
  > => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
      return choice.outcome;
    }
    setGuideOpen(true);
    return "guide";
  }, [deferredPrompt]);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  }, []);

  const applyUpdate = useCallback(() => {
    if (!waitingWorker) return;
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  }, [waitingWorker]);

  const canPromptInstall = Boolean(deferredPrompt);
  const canShowInstall = !isStandalone && (canPromptInstall || isIOS);
  const hidePromptsOnRoute =
    pathname.startsWith("/m/") || pathname === "/offline";

  const showFloatingInstall =
    mounted &&
    !isStandalone &&
    !bannerDismissed &&
    !hidePromptsOnRoute &&
    canPromptInstall;

  return (
    <PwaContext.Provider
      value={{
        isStandalone,
        isIOS,
        isOnline,
        canPromptInstall,
        canShowInstall,
        promptInstall,
        openInstallGuide: () => setGuideOpen(true),
      }}
    >
      {children}

      {mounted && !isOnline && pathname !== "/offline" && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50/95 px-4 py-2 text-xs font-semibold text-amber-900 shadow-lg backdrop-blur"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span>{t("pwa.offlineBanner")}</span>
        </div>
      )}

      {mounted && waitingWorker && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-2xl border border-emerald-200 bg-white/95 px-4 py-3 shadow-xl backdrop-blur"
        >
          <RefreshCw className="h-4 w-4 text-emerald-700 shrink-0" />
          <span className="text-xs font-semibold text-slate-800">
            {t("pwa.updateReady")}
          </span>
          <button
            type="button"
            onClick={applyUpdate}
            className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
          >
            {t("pwa.updateNow")}
          </button>
        </div>
      )}

      {showFloatingInstall && (
        <div className="fixed bottom-4 right-4 z-40 max-w-xs rounded-2xl border border-slate-200/90 bg-white/95 p-3.5 shadow-2xl backdrop-blur-md">
          <div className="flex items-start gap-3">
            <SchoolLogo size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-slate-900">
                {t("pwa.installTitle")}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                {t("pwa.installDesc")}
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void promptInstall()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t("pwa.installNow")}
                </button>
                <button
                  type="button"
                  onClick={dismissBanner}
                  className="rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
                >
                  {t("pwa.dismiss")}
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissBanner}
              aria-label={t("common.close")}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {mounted &&
        guideOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
            onClick={() => setGuideOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <SchoolLogo size="md" />
                  <div>
                    <h2
                      id="pwa-guide-title"
                      className="text-base font-bold text-slate-900"
                    >
                      {t("pwa.installTitle")}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {t("landing.productTag")}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  aria-label={t("common.close")}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                {t("pwa.installDesc")}
              </p>

              {isIOS ? (
                <ol className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs font-medium text-slate-700">
                  <li className="flex items-center gap-2.5">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-sky-600">
                      <Share className="h-3.5 w-3.5" />
                    </span>
                    <span>{t("pwa.iosStep1")}</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-emerald-700">
                      <PlusSquare className="h-3.5 w-3.5" />
                    </span>
                    <span>{t("pwa.iosStep2")}</span>
                  </li>
                </ol>
              ) : (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs font-medium text-slate-700">
                  <MonitorSmartphone className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
                  <span>{t("pwa.browserHint")}</span>
                </div>
              )}

              <div className="mt-5 flex justify-end gap-2">
                {deferredPrompt && (
                  <button
                    type="button"
                    onClick={() => void promptInstall()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {t("pwa.installNow")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  {t("common.close")}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </PwaContext.Provider>
  );
}
