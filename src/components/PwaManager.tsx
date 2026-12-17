"use client";

import React, { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_STORAGE_KEY = "ia_fsm_pwa_banner_dismissed";

export function PwaManager() {
  const [isMounted, setIsMounted] = useState(false);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    setIsMounted(true);

    try {
      if (window.localStorage.getItem(DISMISS_STORAGE_KEY) === "1") {
        setDismissed(true);
      }
    } catch {
      // Ignore storage read errors
    }

    const nav = window.navigator as Navigator & { standalone?: boolean };
    const standaloneMode =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean(nav.standalone);
    setIsStandalone(standaloneMode);

    let swRegistration: ServiceWorkerRegistration | null = null;

    const updateServiceWorker = (fallbackLookup = true) => {
      // Offline: an update check can only fail (Safari logs it as an error)
      if (!navigator.onLine) return;
      if (swRegistration) {
        swRegistration.update().catch(() => {});
        return;
      }
      if (fallbackLookup && "serviceWorker" in navigator) {
        navigator.serviceWorker
          .getRegistration("/")
          .then((reg) => {
            if (reg) {
              swRegistration = reg;
              reg.update().catch(() => {});
            }
          })
          .catch(() => {});
      }
    };

    // Offline warm-up: hand the SW every same-origin asset this page already
    // loaded (first visit happens before the SW controls the page).
    let warmupDone = false;
    const warmOfflineShell = () => {
      if (warmupDone || !("serviceWorker" in navigator) || !navigator.onLine) {
        return;
      }
      warmupDone = true;
      navigator.serviceWorker.ready
        .then((reg) => {
          const target = reg.active;
          if (!target) return;
          const origin = window.location.origin;
          const isHome = window.location.pathname === "/";
          const urls = new Set<string>();
          if (isHome) urls.add("/");
          for (const entry of performance.getEntriesByType("resource")) {
            const name = entry.name;
            if (
              name.startsWith(`${origin}/_next/static/`) ||
              name.startsWith(`${origin}/icons/`)
            ) {
              urls.add(name);
            }
          }
          target.postMessage({
            type: "CACHE_URLS",
            urls: Array.from(urls),
            prune: isHome,
          });
        })
        .catch(() => {});
    };

    const onWindowLoad = () => {
      window.setTimeout(warmOfflineShell, 1500);
    };
    if (document.readyState === "complete") {
      onWindowLoad();
    } else {
      window.addEventListener("load", onWindowLoad, { once: true });
    }

    // Offline with an active SW: re-registering only triggers a failing
    // /sw.js fetch (WebKit logs it as a console error); it runs when online.
    const swAlreadyActive = Boolean(navigator.serviceWorker?.controller);
    if ("serviceWorker" in navigator && (navigator.onLine || !swAlreadyActive)) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((registration) => {
          swRegistration = registration;
          if (navigator.onLine) registration.update().catch(() => {});
        })
        .catch(() => {
          // Non-blocking SW registration fallback
        });
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        updateServiceWorker(true);
      }
    };

    const onPageShow = (e: PageTransitionEvent) => {
      updateServiceWorker(e.persisted);
    };

    if ("serviceWorker" in navigator) {
      document.addEventListener("visibilitychange", onVisibilityChange);
      window.addEventListener("pageshow", onPageShow);
    }

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    return () => {
      if ("serviceWorker" in navigator) {
        document.removeEventListener("visibilitychange", onVisibilityChange);
        window.removeEventListener("pageshow", onPageShow);
      }
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      window.removeEventListener("load", onWindowLoad);
    };
  }, []);

  async function handleInstall() {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
    } catch {
      setDeferredPrompt(null);
    }
  }

  function handleDismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, "1");
    } catch {
      // Ignore storage write errors
    }
  }

  if (!isMounted || !deferredPrompt || dismissed || isStandalone) {
    return null;
  }

  return (
    <aside
      aria-label="Installer l'application"
      className="glass-blueprint fixed bottom-4 left-4 right-4 z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[4px] border border-blueprint/40 p-3 shadow-blueprint"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <BrandLogo className="h-10 w-10" />
        <div className="min-w-0">
          <p className="truncate font-mono text-xs font-bold text-ink">
            Installer l&apos;application
          </p>
          <p className="truncate font-mono text-[10px] text-slate-body">
            Accès rapide depuis l&apos;écran d&apos;accueil
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={handleInstall}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint px-3 py-2 font-mono text-xs font-semibold text-white transition-colors hover:bg-blueprint-hover"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Installer</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Fermer la bannière d'installation"
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-[3px] border border-grid-line bg-surface text-slate-meta transition-colors hover:border-blueprint hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
