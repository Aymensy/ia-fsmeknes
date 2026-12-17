"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";

/**
 * One-time 2-step spotlight tour for "Mode hors-ligne".
 * Purely client-side (renders nothing until started → no hydration impact).
 * Never downloads anything: it only points at the existing manual buttons.
 */

export const OFFLINE_TOUR_SEEN_KEY = "ia_offline_tour_v1_seen";
export const TOUR_TARGET_BUTTON = "offline-mode-button";
export const TOUR_TARGET_DOWNLOAD_ALL = "offline-download-all";

const START_DELAY_MS = 1200;
const POLL_MS = 400;
const MAX_WAIT_MS = 5 * 60 * 1000;
const SPOT_PAD = 6;
const EDGE = 12;
const GAP = 56; // room for the arrow between card and target

type Step = 1 | 2;
interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function markSeen(): void {
  try {
    window.localStorage.setItem(OFFLINE_TOUR_SEEN_KEY, "1");
  } catch {
    // Storage unavailable: the tour simply may show again
  }
}

function hasSeen(): boolean {
  try {
    return window.localStorage.getItem(OFFLINE_TOUR_SEEN_KEY) === "1";
  } catch {
    return true; // no storage → never risk showing it on every visit
  }
}

function findTarget(name: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-tour="${name}"]`);
}

function isVisible(el: HTMLElement | null): el is HTMLElement {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function anyModalOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

async function hasCachedPdfs(): Promise<boolean> {
  try {
    if (typeof caches === "undefined") return false;
    // caches.has() first: caches.open() would create the cache as a side effect
    if (!(await caches.has("ia-pdfs-v1"))) return false;
    return (await (await caches.open("ia-pdfs-v1")).keys()).length > 0;
  } catch {
    return false;
  }
}

function sameRect(a: Rect | null, b: Rect | null): boolean {
  if (!a || !b) return a === b;
  return (
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5
  );
}

interface OfflineTourProps {
  drawerOpen: boolean;
  onOpenDrawer: () => void;
  /** Incremented by "Revoir le guide" to replay the tour. */
  replayToken: number;
}

export function OfflineTour({ drawerOpen, onOpenDrawer, replayToken }: OfflineTourProps) {
  const [step, setStep] = useState<Step | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [cardSize, setCardSize] = useState({ w: 320, h: 190 });
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const stepRef = useRef<Step | null>(null);
  stepRef.current = step;

  const finish = useCallback(() => {
    markSeen();
    setStep(null);
    setRect(null);
  }, []);

  // ---- First-visit trigger -------------------------------------------------
  useEffect(() => {
    if (hasSeen()) return;
    let cancelled = false;
    let readySince = 0;
    const startedAt = Date.now();

    const tick = async () => {
      if (cancelled || stepRef.current !== null) return;
      if (hasSeen() || Date.now() - startedAt > MAX_WAIT_MS) {
        window.clearInterval(timer);
        return;
      }
      const ready =
        navigator.onLine &&
        !anyModalOpen() &&
        isVisible(findTarget(TOUR_TARGET_BUTTON));
      if (!ready) {
        readySince = 0;
        return;
      }
      if (!readySince) readySince = Date.now();
      if (Date.now() - readySince < START_DELAY_MS) return;
      window.clearInterval(timer);
      if (await hasCachedPdfs()) {
        markSeen(); // already uses offline mode: no need for the guide
        return;
      }
      if (!cancelled && !anyModalOpen() && navigator.onLine) setStep(1);
    };

    const timer = window.setInterval(() => void tick(), POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  // ---- Replay ("Revoir le guide") -----------------------------------------
  useEffect(() => {
    if (replayToken === 0) return;
    // Let the drawer close first
    const t = window.setTimeout(() => setStep(1), 350);
    return () => window.clearTimeout(t);
  }, [replayToken]);

  // ---- Step transitions driven by the drawer ------------------------------
  useEffect(() => {
    if (step === 1 && drawerOpen) setStep(2);
    else if (step === 2 && !drawerOpen) finish();
  }, [step, drawerOpen, finish]);

  // ---- Track target position (layout changes, drawer animation, scroll) ---
  useLayoutEffect(() => {
    if (step === null) return;
    const name = step === 1 ? TOUR_TARGET_BUTTON : TOUR_TARGET_DOWNLOAD_ALL;
    let raf = 0;
    let missingSince = 0;
    let scrolled = false;

    const measure = () => {
      const el = findTarget(name);
      if (isVisible(el)) {
        missingSince = 0;
        if (step === 2 && !scrolled) {
          scrolled = true;
          el.scrollIntoView({ block: "center", behavior: "auto" });
        }
        const r = el.getBoundingClientRect();
        const next = { top: r.top, left: r.left, width: r.width, height: r.height };
        setRect((prev) => (sameRect(prev, next) ? prev : next));
      } else {
        if (!missingSince) missingSince = Date.now();
        // Target gone (e.g. everything already downloaded): end quietly
        if (Date.now() - missingSince > 1500) {
          finish();
          return;
        }
      }
      setViewport((prev) =>
        prev.w === window.innerWidth && prev.h === window.innerHeight
          ? prev
          : { w: window.innerWidth, h: window.innerHeight }
      );
      const card = cardRef.current;
      if (card) {
        const w = card.offsetWidth;
        const h = card.offsetHeight;
        setCardSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
      raf = window.requestAnimationFrame(measure);
    };
    raf = window.requestAnimationFrame(measure);
    return () => window.cancelAnimationFrame(raf);
  }, [step, finish]);

  // ---- Keyboard + "Tout télécharger" click detection ----------------------
  useEffect(() => {
    if (step === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    const onClickCapture = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (stepRef.current === 2 && target?.closest(`[data-tour="${TOUR_TARGET_DOWNLOAD_ALL}"]`)) {
        finish(); // the download itself starts normally
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("click", onClickCapture, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClickCapture, true);
    };
  }, [step, finish]);

  // Focus the primary action for keyboard / screen-reader users
  useEffect(() => {
    if (step !== null && rect) primaryRef.current?.focus({ preventScroll: true });
    // only when the step changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, rect === null]);

  if (step === null || !rect || viewport.w === 0) return null;

  // ---- Geometry -------------------------------------------------------------
  const vw = viewport.w;
  const vh = viewport.h;
  const hole = {
    top: Math.max(0, rect.top - SPOT_PAD),
    left: Math.max(0, rect.left - SPOT_PAD),
    width: rect.width + SPOT_PAD * 2,
    height: rect.height + SPOT_PAD * 2,
  };
  const holeBottom = hole.top + hole.height;
  const holeRight = hole.left + hole.width;

  const cardW = Math.min(340, vw - EDGE * 2);
  const cardH = cardSize.h;
  const spaceBelow = vh - holeBottom;
  const placeBelow = spaceBelow >= cardH + GAP + EDGE || spaceBelow >= hole.top;
  const targetCx = rect.left + rect.width / 2;
  const cardLeft = Math.min(Math.max(targetCx - cardW / 2, EDGE), vw - cardW - EDGE);
  const rawTop = placeBelow ? holeBottom + GAP : hole.top - GAP - cardH;
  const cardTop = Math.min(Math.max(rawTop, EDGE), Math.max(EDGE, vh - cardH - EDGE));

  // Arrow: from the card edge facing the target to the spotlight edge
  const startX = Math.min(Math.max(targetCx, cardLeft + 28), cardLeft + cardW - 28);
  const startY = placeBelow ? cardTop - 4 : cardTop + cardH + 4;
  const endX = targetCx;
  const endY = placeBelow ? holeBottom + 8 : hole.top - 8;
  const bend = Math.max(-60, Math.min(60, (endX - startX) * 0.5 + (startX < vw / 2 ? 28 : -28)));
  const ctrlX = (startX + endX) / 2 + bend;
  const ctrlY = (startY + endY) / 2;
  const arrowPath = `M ${startX} ${startY} Q ${ctrlX} ${ctrlY} ${endX} ${endY}`;
  // Arrowhead aligned with the curve tangent at the end
  const angle = Math.atan2(endY - ctrlY, endX - ctrlX);
  const head = 9;
  const headPath = `M ${endX - head * Math.cos(angle - 0.45)} ${endY - head * Math.sin(angle - 0.45)} L ${endX} ${endY} L ${endX - head * Math.cos(angle + 0.45)} ${endY - head * Math.sin(angle + 0.45)}`;

  // Click-catchers around the hole: dismiss on backdrop click, while clicks on
  // the highlighted target fall through to the real button underneath.
  const catcher = "pointer-events-auto absolute";
  const titleId = "offline-tour-title";

  return (
    <div className="pointer-events-none fixed inset-0 z-[70]" data-offline-tour={step}>
      <div className={catcher} style={{ top: 0, left: 0, right: 0, height: hole.top }} onClick={finish} />
      <div className={catcher} style={{ top: holeBottom, left: 0, right: 0, bottom: 0 }} onClick={finish} />
      <div className={catcher} style={{ top: hole.top, left: 0, width: hole.left, height: hole.height }} onClick={finish} />
      <div className={catcher} style={{ top: hole.top, left: holeRight, right: 0, height: hole.height }} onClick={finish} />

      {/* Dimmed backdrop with a hole + pulsing blue spotlight ring */}
      <div
        aria-hidden="true"
        className="absolute rounded-[6px] transition-[top,left,width,height] duration-200 ease-out"
        style={{
          ...hole,
          boxShadow: "0 0 0 9999px rgb(2 6 23 / 0.55)",
        }}
      />
      <div
        aria-hidden="true"
        className="offline-tour-ring absolute rounded-[6px] border-2 border-blueprint"
        style={hole}
      />

      {/* Animated arrow */}
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible text-blueprint" width={vw} height={vh}>
        <path d={arrowPath} fill="none" stroke="white" strokeOpacity="0.85" strokeWidth="5" strokeLinecap="round" />
        <path d={headPath} fill="none" stroke="white" strokeOpacity="0.85" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path className="offline-tour-arrow" d={arrowPath} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="6 6" />
        <path d={headPath} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>

      {/* Tooltip card */}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        className="offline-tour-card pointer-events-auto absolute rounded-[4px] border border-grid-line bg-surface p-4 text-ink shadow-card"
        style={{ top: cardTop, left: cardLeft, width: cardW }}
        onClick={(e) => e.stopPropagation()}
      >
        {step === 1 ? (
          <>
            <span className="inline-flex items-center gap-1 rounded-[2px] bg-blueprint-tint px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-blueprint">
              <Sparkles className="h-3 w-3" />
              Nouveau • Hors-ligne
            </span>
            <h2 id={titleId} className="mt-2 font-mono text-sm font-bold text-ink">
              Révisez vos cours sans connexion
            </h2>
            <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-slate-body">
              Cliquez ici pour télécharger tous les cours en une fois et les lire à la fac
              ou dans le bus sans 4G.
            </p>
            <div className="mt-3.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={finish}
                className="rounded-[3px] px-2 py-1.5 font-mono text-[11px] font-semibold text-slate-meta transition-colors hover:text-ink"
              >
                Passer
              </button>
              <button
                ref={primaryRef}
                type="button"
                onClick={onOpenDrawer}
                className="inline-flex items-center gap-1 rounded-[3px] border border-blueprint bg-blueprint px-3 py-1.5 font-mono text-xs font-semibold text-white shadow-blueprint-sm transition-colors hover:bg-blueprint-hover"
              >
                Me montrer →
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-blueprint">
              2 / 2
            </span>
            <h2 id={titleId} className="mt-1 font-mono text-sm font-bold text-ink">
              Tout sauvegarder en un clic
            </h2>
            <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-slate-body">
              Appuyez ici en Wi-Fi pour télécharger tout le semestre, ou utilisez le bouton
              « Hors-ligne » sur un seul module.
            </p>
            <div className="mt-3.5 flex justify-end">
              <button
                ref={primaryRef}
                type="button"
                onClick={finish}
                className="inline-flex items-center rounded-[3px] border border-blueprint bg-blueprint px-3 py-1.5 font-mono text-xs font-semibold text-white shadow-blueprint-sm transition-colors hover:bg-blueprint-hover"
              >
                Compris !
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
