"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, Timer } from "lucide-react";
import { formatCasablancaDateTime } from "@/lib/casablanca-time";
import type { SiteCountdown } from "@/lib/types";

interface ExamCountdownBannerProps {
  initialCountdown: SiteCountdown | null;
}

const SYNC_THROTTLE_MS = 10_000;

interface RemainingParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isExpired: boolean;
}

function computeRemaining(targetIso: string, nowMs: number): RemainingParts {
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds, isExpired: false };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isSameCountdown(
  a: SiteCountdown | null,
  b: SiteCountdown | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.is_enabled === b.is_enabled &&
    a.title === b.title &&
    a.target_at === b.target_at &&
    a.updated_at === b.updated_at
  );
}

export function ExamCountdownBanner({
  initialCountdown,
}: ExamCountdownBannerProps) {
  const [countdown, setCountdown] = useState<SiteCountdown | null>(
    initialCountdown
  );
  const [nowMs, setNowMs] = useState<number | null>(null);

  const lastSyncAtRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const queuedForceRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    setCountdown((prev) =>
      isSameCountdown(prev, initialCountdown) ? prev : initialCountdown
    );
  }, [initialCountdown]);

  const syncCountdown = useCallback(async (force = false) => {
    if (inFlightRef.current) {
      if (force) queuedForceRef.current = true;
      return;
    }
    const now = Date.now();
    if (!force && now - lastSyncAtRef.current < SYNC_THROTTLE_MS) return;

    inFlightRef.current = true;
    lastSyncAtRef.current = now;
    try {
      const res = await fetch("/api/countdown", { cache: "no-store" });
      if (!res.ok || !mountedRef.current) return;
      const data = (await res.json()) as { countdown?: SiteCountdown | null };
      if (!mountedRef.current || !("countdown" in data)) return;
      const next = data.countdown ?? null;
      setCountdown((prev) => (isSameCountdown(prev, next) ? prev : next));
    } catch {
      // Keep current state silently when offline
    } finally {
      inFlightRef.current = false;
      if (queuedForceRef.current && mountedRef.current) {
        queuedForceRef.current = false;
        void syncCountdown(true);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void syncCountdown(true);

    const onVisibility = () => {
      if (document.visibilityState === "visible") void syncCountdown();
    };
    const onFocus = () => void syncCountdown();
    const onPageShow = () => void syncCountdown();
    const onCustomRefresh = () => void syncCountdown(true);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("ia-fsmeknes:refresh", onCustomRefresh);

    return () => {
      mountedRef.current = false;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("ia-fsmeknes:refresh", onCustomRefresh);
    };
  }, [syncCountdown]);

  useEffect(() => {
    if (!countdown?.is_enabled) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [countdown?.is_enabled, countdown?.target_at]);

  if (!countdown || !countdown.is_enabled) {
    return null;
  }

  const remaining =
    nowMs !== null ? computeRemaining(countdown.target_at, nowMs) : null;

  const units = [
    {
      label: "JOURS",
      value: remaining ? String(remaining.days) : "--",
    },
    {
      label: "HEURES",
      value: remaining ? pad2(remaining.hours) : "--",
    },
    {
      label: "MIN",
      value: remaining ? pad2(remaining.minutes) : "--",
    },
    {
      label: "SEC",
      value: remaining ? pad2(remaining.seconds) : "--",
    },
  ];

  return (
    <section
      aria-label="Compte à rebours des examens"
      className="mb-8 rounded-[4px] border border-blueprint/40 bg-surface p-4 shadow-blueprint-sm sm:p-5"
    >
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 rounded-[2px] border border-blueprint/30 bg-blueprint-tint px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-blueprint">
            <Timer className="h-3 w-3" />
            <span>Compte à rebours</span>
          </div>
          <h2 className="mt-2 font-mono text-sm font-bold text-ink sm:text-base">
            {countdown.title}
          </h2>
          <p className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-slate-meta">
            <CalendarClock className="h-3.5 w-3.5 text-blueprint" />
            {/* Time-zone data can differ between server and device: never fail hydration */}
            <span suppressHydrationWarning>{formatCasablancaDateTime(countdown.target_at)}</span>
          </p>
        </div>

        {remaining?.isExpired ? (
          <div className="rounded-[3px] border border-blueprint/40 bg-blueprint-tint px-4 py-2.5 font-mono text-xs font-semibold text-blueprint">
            Session en cours — Bon courage à toute la promo !
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
            {units.map((u) => (
              <div
                key={u.label}
                className="flex min-w-[60px] flex-col items-center justify-center rounded-[3px] border border-grid-line bg-paper px-2.5 py-2 sm:min-w-[70px]"
              >
                <span className="font-mono text-lg font-bold tabular-nums text-blueprint sm:text-xl">
                  {u.value}
                </span>
                <span className="font-mono text-[9px] font-semibold uppercase tracking-widest text-slate-meta">
                  {u.label}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
