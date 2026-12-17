"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ShieldCheck } from "lucide-react";
import {
  getDeviceId,
  hasAcceptedCharter,
  markCharterAccepted,
} from "@/lib/fingerprint";

interface WelcomeCharterModalProps {
  onAccepted?: (deviceId: string) => void;
}

export function WelcomeCharterModal({ onAccepted }: WelcomeCharterModalProps) {
  const [isMounted, setIsMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [checked, setChecked] = useState(false);
  const [deviceId, setDeviceId] = useState<string>("");
  const onAcceptedRef = useRef(onAccepted);
  onAcceptedRef.current = onAccepted;

  useEffect(() => {
    setIsMounted(true);
    let active = true;
    (async () => {
      const id = await getDeviceId();
      if (!active) return;
      setDeviceId(id);
      const accepted = hasAcceptedCharter(id);
      if (accepted) {
        onAcceptedRef.current?.(id);
      } else {
        setIsOpen(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!isMounted) {
    return null;
  }

  function handleAccept() {
    if (!checked || !deviceId) return;
    markCharterAccepted(deviceId);
    setIsOpen(false);
    onAcceptedRef.current?.(deviceId);
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-md dark:bg-black/70"
          role="dialog"
          aria-modal="true"
          aria-labelledby="charter-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.24, ease: "easeOut" }}
            className="glass-blueprint relative w-full max-w-xl overflow-hidden rounded-[4px] p-6 sm:p-8"
          >
            {/* Technical blueprint top metadata bar */}
            <div className="mb-4 flex items-center justify-between border-b border-grid-line pb-3">
              <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-widest text-blueprint">
                <ShieldCheck className="h-4 w-4" />
                [ CHARTE ÉTUDIANTE • FS MEKNÈS ]
              </span>
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-meta">
                FIG_000
              </span>
            </div>

            <div className="dither-divider mb-5" />

            <h2
              id="charter-modal-title"
              className="font-pixel text-xl font-bold uppercase leading-snug tracking-tight text-blueprint sm:text-2xl"
            >
              Bienvenue sur l&apos;espace d&apos;entraide — Informatique Appliquée
            </h2>

            <p className="editorial-dropcap mt-4 font-serif text-[16px] leading-relaxed text-ink sm:text-[17px]">
              Ce site a été créé par un étudiant comme vous, par pur esprit
              d&apos;entraide et en accès libre pour toute la promo. Merci de ne
              pas le saboter ni d&apos;envoyer des fichiers inutiles — c&apos;est
              un projet bénévole fait uniquement pour nous aider à réussir notre
              parcours ensemble.
            </p>

            {/* Interactive Charter Checkbox */}
            <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-[3px] border border-grid-line bg-blueprint-tint/55 p-3.5 transition-colors hover:border-blueprint/60">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                className="sr-only"
              />
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] border transition-all ${
                  checked
                    ? "border-blueprint bg-blueprint text-white shadow-blueprint-sm"
                    : "border-slate-meta bg-surface"
                }`}
              >
                {checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
              </span>
              <span className="font-mono text-xs font-medium leading-relaxed text-ink sm:text-[13px]">
                J&apos;ai compris et je m&apos;engage à respecter cet espace
              </span>
            </label>

            <div className="mt-6 flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
              <span className="font-mono text-[10px] text-slate-meta">
                ID APPAREIL : {deviceId ? `${deviceId.slice(0, 12)}…` : "..."}
              </span>

              <button
                type="button"
                disabled={!checked}
                onClick={handleAccept}
                className={`inline-flex items-center justify-center rounded-[3px] border px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider transition-all ${
                  checked
                    ? "cursor-pointer border-blueprint bg-blueprint text-white shadow-blueprint hover:-translate-y-0.5 hover:bg-blueprint-hover hover:shadow-[4px_4px_0px_#1439CC,0_0_24px_rgba(27,77,255,0.45)]"
                    : "cursor-not-allowed border-grid-line bg-grid-line/70 text-slate-meta opacity-60"
                }`}
              >
                Accéder aux ressources
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
