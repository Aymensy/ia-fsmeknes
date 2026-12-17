"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Flag, Loader2, Send, X } from "lucide-react";
import {
  getBugClientContext,
  getClientPageUrl,
  getClientViewport,
} from "@/lib/bug-reporter-client";
import { MANUAL_BUG_CATEGORIES } from "@/lib/bug-utils";
import { OFFLINE_REQUIRED_MESSAGE, useOnlineStatus } from "@/lib/use-online-status";
import type { ManualBugCategory } from "@/lib/types";

export function ReportBugButton() {
  const [isOpen, setIsOpen] = useState(false);
  const [category, setCategory] = useState<ManualBugCategory>("pdf_broken");
  const [message, setMessage] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting]);

  function openModal() {
    setCategory("pdf_broken");
    setMessage("");
    setHoneypot("");
    setErrorMsg(null);
    setSubmitted(false);
    setIsOpen(true);
  }

  function closeModal() {
    if (isSubmitting) return;
    setIsOpen(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmed = message.trim();
    if (trimmed.length < 10) {
      setErrorMsg("Veuillez décrire le problème en au moins 10 caractères.");
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const res = await fetch("/api/report-bug", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "manual",
          category,
          message: trimmed,
          page_url: getClientPageUrl(),
          viewport: getClientViewport(),
          context: getBugClientContext(),
          website_url: honeypot,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };

      if (!res.ok) {
        setErrorMsg(
          data.error ?? "Impossible d'envoyer le signalement pour le moment."
        );
        return;
      }

      setSubmitted(true);
      setMessage("");
      setHoneypot("");
    } catch {
      setErrorMsg("Erreur réseau. Vérifiez votre connexion et réessayez.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const trimmedLength = message.trim().length;

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        disabled={!isOnline}
        title={isOnline ? undefined : OFFLINE_REQUIRED_MESSAGE}
        className="inline-flex items-center gap-1.5 rounded-[3px] border border-grid-line bg-paper/80 px-2.5 py-1 font-mono text-[11px] font-medium text-slate-body transition-colors hover:border-blueprint hover:text-blueprint disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Flag className="h-3 w-3 text-blueprint" />
        <span>Signaler un problème</span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-md dark:bg-black/70 sm:p-5"
            onClick={closeModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-bug-modal-title"
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-blueprint max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[4px] p-5 text-left sm:p-6"
            >
              <div className="mb-4 flex items-center justify-between border-b border-grid-line pb-3">
                <div>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-blueprint">
                    [ SIGNALEMENT • ENTRAIDE IA FS MEKNÈS ]
                  </span>
                  <h2
                    id="report-bug-modal-title"
                    className="mt-1 font-pixel text-lg font-bold uppercase text-ink sm:text-xl"
                  >
                    Signaler un problème
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSubmitting}
                  aria-label="Fermer"
                  className="rounded-[3px] border border-grid-line bg-surface p-2 text-slate-body transition-colors hover:border-blueprint hover:text-blueprint disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {submitted ? (
                <div className="space-y-4 py-3">
                  <div className="flex items-start gap-3 rounded-[3px] border border-emerald-400 bg-emerald-50 p-4 font-mono text-xs text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div>
                      <p className="font-bold">
                        Merci ! Votre signalement a bien été envoyé.
                      </p>
                      <p className="mt-1 text-[11px] opacity-90">
                        L&apos;équipe technique examinera le problème dès que
                        possible.
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
                      className="rounded-[3px] border border-blueprint bg-blueprint px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-white shadow-blueprint-sm transition-colors hover:bg-blueprint-hover"
                    >
                      Fermer
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* Invisible Honeypot Trap */}
                  <div className="sr-only" aria-hidden="true">
                    <label htmlFor="report_website_url">Site web</label>
                    <input
                      id="report_website_url"
                      name="website_url"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                    />
                  </div>

                  <div>
                    <span className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-body">
                      Type de problème *
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Type de problème"
                      className="grid gap-2"
                    >
                      {MANUAL_BUG_CATEGORIES.map((item) => {
                        const selected = category === item.value;
                        return (
                          <button
                            key={item.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            disabled={isSubmitting}
                            onClick={() => setCategory(item.value)}
                            className={`flex items-center justify-between rounded-[3px] border px-3 py-2 text-left font-mono text-xs transition-all ${
                              selected
                                ? "border-blueprint bg-blueprint-tint font-semibold text-blueprint shadow-blueprint-sm"
                                : "border-grid-line bg-surface text-slate-body hover:border-blueprint/60 hover:text-ink"
                            }`}
                          >
                            <span>{item.label}</span>
                            <span
                              className={`h-2.5 w-2.5 rounded-full border ${
                                selected
                                  ? "border-blueprint bg-blueprint"
                                  : "border-slate-meta bg-transparent"
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label
                        htmlFor="bug-report-description"
                        className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-body"
                      >
                        Description du problème *
                      </label>
                      <span
                        className={`font-mono text-[10px] ${
                          trimmedLength > 0 && trimmedLength < 10
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-slate-meta"
                        }`}
                      >
                        {trimmedLength}/1000
                      </span>
                    </div>
                    <textarea
                      id="bug-report-description"
                      required
                      minLength={10}
                      maxLength={1000}
                      rows={4}
                      disabled={isSubmitting}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Décrivez ce qui ne fonctionne pas (ex: nom du PDF, module concerné, bouton qui ne répond pas, erreur affichée...)"
                      className="w-full rounded-[3px] border border-grid-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none placeholder:text-slate-meta focus:border-blueprint disabled:opacity-60"
                    />
                  </div>

                  <p className="rounded-[3px] border border-grid-line/80 bg-paper/70 px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-meta">
                    La page actuelle et les infos de votre appareil sont incluses
                    automatiquement pour nous aider à corriger le souci.
                  </p>

                  {errorMsg && (
                    <div className="rounded-[3px] border border-red-400 bg-red-50 px-3 py-2 font-mono text-xs text-red-700 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200">
                      {errorMsg}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={closeModal}
                      disabled={isSubmitting}
                      className="rounded-[3px] border border-grid-line bg-surface px-4 py-2 font-mono text-xs font-medium text-slate-body hover:border-ink hover:text-ink disabled:opacity-50"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="inline-flex items-center gap-2 rounded-[3px] border border-blueprint bg-blueprint px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-white shadow-blueprint-sm transition-colors hover:bg-blueprint-hover disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Envoi en cours...
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5" />
                          Envoyer
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
