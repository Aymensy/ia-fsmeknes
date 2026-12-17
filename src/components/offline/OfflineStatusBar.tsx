"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Wifi, WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/lib/use-online-status";

interface OfflineStatusBarProps {
  /** Called once each time the connection comes back. */
  onReconnect?: () => void;
}

const TOAST_MS = 3500;

export function OfflineStatusBar({ onReconnect }: OfflineStatusBarProps) {
  const isOnline = useOnlineStatus();
  const [showToast, setShowToast] = useState(false);
  const wasOnlineRef = useRef(isOnline);
  const onReconnectRef = useRef(onReconnect);

  useEffect(() => {
    onReconnectRef.current = onReconnect;
  }, [onReconnect]);

  useEffect(() => {
    const was = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;
    if (!was && isOnline) {
      setShowToast(true);
      onReconnectRef.current?.();
      const t = window.setTimeout(() => setShowToast(false), TOAST_MS);
      return () => window.clearTimeout(t);
    }
    if (!isOnline) setShowToast(false);
    return undefined;
  }, [isOnline]);

  return (
    <>
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="mx-auto mb-5 flex max-w-7xl items-center gap-2 rounded-[3px] border border-amber-500/50 bg-amber-50/80 px-3 py-2 font-mono text-[11px] font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>Mode hors-ligne — Cours téléchargés et recherche disponibles</span>
        </div>
      )}

      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex justify-center px-4">
        <AnimatePresence>
          {showToast && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.18 }}
              className="rounded-[3px] border border-emerald-400 bg-surface px-3.5 py-2 font-mono text-xs font-semibold text-emerald-800 shadow-card dark:border-emerald-700 dark:text-emerald-300"
            >
              <span className="inline-flex items-center gap-1.5">
                <Wifi className="h-3.5 w-3.5" />
                Connexion rétablie
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
