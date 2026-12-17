"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

const PULL_THRESHOLD = 68;
const MAX_PULL_DISTANCE = 105;
const DOCKED_REFRESH_DISTANCE = 56;
const REFRESH_HOLD_MS = 600;
const REFRESH_EVENT = "ia-fsmeknes:refresh";

function isAtTop(): boolean {
  return (
    window.scrollY <= 0 &&
    (document.scrollingElement?.scrollTop ?? 0) <= 0
  );
}

function hasBlockingModal(): boolean {
  return (
    Boolean(document.querySelector('[role="dialog"]')) ||
    document.body.style.overflow === "hidden"
  );
}

function hasScrollableAncestorOrInput(target: EventTarget | null): boolean {
  let current = target instanceof HTMLElement ? target : null;
  while (current && current !== document.body) {
    const tag = current.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return true;
    }
    if (current.scrollTop > 0) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

export function PullToRefresh() {
  const router = useRouter();
  const [isMounted, setIsMounted] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const pullDistanceRef = useRef(0);
  const refreshingRef = useRef(false);
  const trackingRef = useRef(false);
  const horizontalLockRef = useRef(false);
  const hapticFiredRef = useRef(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (!isMounted) return;

    const resetPull = () => {
      trackingRef.current = false;
      horizontalLockRef.current = false;
      hapticFiredRef.current = false;
      pullDistanceRef.current = 0;
      setPullDistance(0);
      setIsDragging(false);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || refreshingRef.current) {
        trackingRef.current = false;
        return;
      }
      if (
        !isAtTop() ||
        hasBlockingModal() ||
        hasScrollableAncestorOrInput(e.target)
      ) {
        trackingRef.current = false;
        return;
      }
      const touch = e.touches[0];
      startXRef.current = touch.clientX;
      startYRef.current = touch.clientY;
      trackingRef.current = true;
      horizontalLockRef.current = false;
      hapticFiredRef.current = false;
      setIsDragging(true);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (
        !trackingRef.current ||
        refreshingRef.current ||
        horizontalLockRef.current
      ) {
        return;
      }
      if (e.touches.length !== 1 || !isAtTop() || hasBlockingModal()) {
        resetPull();
        return;
      }

      const touch = e.touches[0];
      const deltaY = touch.clientY - startYRef.current;
      const deltaX = touch.clientX - startXRef.current;

      if (
        deltaY < -4 ||
        (Math.abs(deltaX) > 12 && Math.abs(deltaX) >= Math.abs(deltaY))
      ) {
        horizontalLockRef.current = true;
        trackingRef.current = false;
        pullDistanceRef.current = 0;
        hapticFiredRef.current = false;
        setPullDistance(0);
        setIsDragging(false);
        return;
      }

      if (deltaY > 12 && deltaY > Math.abs(deltaX) * 1.5) {
        const nextPull = Math.min(MAX_PULL_DISTANCE, deltaY * 0.45);
        pullDistanceRef.current = nextPull;
        setPullDistance(nextPull);

        if (nextPull >= PULL_THRESHOLD && !hapticFiredRef.current) {
          hapticFiredRef.current = true;
          try {
            navigator.vibrate?.(10);
          } catch {
            // Ignore haptic feedback errors
          }
        } else if (nextPull < PULL_THRESHOLD) {
          hapticFiredRef.current = false;
        }
      } else if (pullDistanceRef.current > 0) {
        pullDistanceRef.current = 0;
        hapticFiredRef.current = false;
        setPullDistance(0);
      }
    };

    const onTouchEnd = () => {
      if (!trackingRef.current && pullDistanceRef.current === 0) {
        setIsDragging(false);
        return;
      }

      trackingRef.current = false;
      horizontalLockRef.current = false;
      setIsDragging(false);

      if (
        !refreshingRef.current &&
        pullDistanceRef.current >= PULL_THRESHOLD &&
        isAtTop() &&
        !hasBlockingModal()
      ) {
        refreshingRef.current = true;
        setIsRefreshing(true);
        pullDistanceRef.current = DOCKED_REFRESH_DISTANCE;
        setPullDistance(DOCKED_REFRESH_DISTANCE);

        window.dispatchEvent(new Event(REFRESH_EVENT));
        // Offline: keep the cached catalog instead of a failing server refresh
        if (navigator.onLine) router.refresh();

        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
        }
        timerRef.current = window.setTimeout(() => {
          refreshingRef.current = false;
          pullDistanceRef.current = 0;
          hapticFiredRef.current = false;
          setIsRefreshing(false);
          setPullDistance(0);
          timerRef.current = null;
        }, REFRESH_HOLD_MS);
      } else {
        pullDistanceRef.current = 0;
        hapticFiredRef.current = false;
        setPullDistance(0);
      }
    };

    const onTouchCancel = () => {
      trackingRef.current = false;
      horizontalLockRef.current = false;
      hapticFiredRef.current = false;
      setIsDragging(false);
      if (!refreshingRef.current) {
        pullDistanceRef.current = 0;
        setPullDistance(0);
      }
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchCancel, { passive: true });

    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchCancel);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isMounted, router]);

  if (!isMounted) {
    return null;
  }

  const isVisible = isRefreshing || pullDistance > 0;
  const translateY = isVisible ? Math.round(pullDistance - 40) : -48;
  const opacity = isRefreshing ? 1 : Math.min(1, pullDistance / 28);
  const readyToRelease = !isRefreshing && pullDistance >= PULL_THRESHOLD;
  const statusText = isRefreshing
    ? "Actualisation..."
    : readyToRelease
      ? "Relâcher pour actualiser"
      : "Tirer pour actualiser";

  return (
    <div
      aria-live="polite"
      aria-hidden={!isVisible}
      className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      <div
        className={`inline-flex items-center gap-2 rounded-full border bg-surface/95 px-3.5 py-1.5 font-mono text-[11px] font-semibold tracking-wide text-ink shadow-blueprint-sm backdrop-blur-md ${
          readyToRelease || isRefreshing
            ? "border-[#1B4DFF] dark:border-blueprint"
            : "border-[#1B4DFF]/55 dark:border-blueprint/60"
        } ${
          isDragging
            ? "transition-none"
            : "transition-[transform,opacity] duration-200 ease-out"
        }`}
        style={{
          transform: `translate3d(0, ${translateY}px, 0)`,
          opacity,
        }}
      >
        <RefreshCw
          className={`h-3.5 w-3.5 shrink-0 text-[#1B4DFF] dark:text-blueprint ${
            isRefreshing ? "animate-spin" : ""
          }`}
          style={
            isRefreshing
              ? undefined
              : { transform: `rotate(${Math.round(pullDistance * 3.2)}deg)` }
          }
        />
        <span>{statusText}</span>
      </div>
    </div>
  );
}
