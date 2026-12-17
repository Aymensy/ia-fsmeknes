"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  HardDriveDownload,
  Loader2,
  ShieldCheck,
  Smartphone,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import { formatBytes } from "@/components/PdfPreviewModal";
import {
  cancelOfflineJob,
  clearOfflineJob,
  getStorageEstimate,
  startOfflineJob,
  useOfflineJob,
  useOfflinePdfs,
  type OfflineBatchItem,
} from "@/lib/offline-pdfs";
import { OFFLINE_REQUIRED_MESSAGE } from "@/lib/use-online-status";
import type { Semester } from "@/lib/types";

interface OfflineModeDrawerProps {
  open: boolean;
  onClose: () => void;
  /** "Revoir le guide": replays the offline onboarding tour. */
  onReplayTour?: () => void;
  semester?: Semester;
  /** Every PDF of the active semester, with its module/semester context. */
  semesterItems: OfflineBatchItem[];
}

export function semesterJobKey(semesterId: string): string {
  return `semester:${semesterId}`;
}

function detectIosBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone =
    Boolean(nav.standalone) ||
    (typeof window !== "undefined" &&
      window.matchMedia?.("(display-mode: standalone)").matches);
  return isIos && !standalone;
}

export function OfflineModeDrawer({
  open,
  onClose,
  onReplayTour,
  semester,
  semesterItems,
}: OfflineModeDrawerProps) {
  const { supported, isOnline, entries, savedIds, totalBytes, clearAll } =
    useOfflinePdfs();
  const jobKey = semesterJobKey(semester?.id ?? "none");
  const job = useOfflineJob(jobKey);
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showIosNote, setShowIosNote] = useState(false);

  useEffect(() => {
    setShowIosNote(detectIosBrowser());
  }, []);

  // Refresh storage figures whenever the drawer is open and the cache changes
  useEffect(() => {
    if (!open) return;
    let active = true;
    void getStorageEstimate().then((est) => {
      if (active) setEstimate(est);
    });
    void navigator.storage
      ?.persisted?.()
      .then((p) => {
        if (active) setPersisted(p);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, entries.length, job?.running]);

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const stats = useMemo(() => {
    let cachedCount = 0;
    let cachedBytes = 0;
    let remainingBytes = 0;
    for (const { resource } of semesterItems) {
      const size = Number(resource.file_size_bytes) || 0;
      if (savedIds.has(resource.id)) {
        cachedCount++;
        cachedBytes += size;
      } else {
        remainingBytes += size;
      }
    }
    return {
      total: semesterItems.length,
      cachedCount,
      cachedBytes,
      remainingCount: semesterItems.length - cachedCount,
      remainingBytes,
    };
  }, [semesterItems, savedIds]);

  const running = Boolean(job?.running);
  const progressPct =
    job && job.total > 0
      ? Math.round(((job.done + job.failed) / job.total) * 100)
      : 0;
  const semCode = semester?.code ?? "semestre";

  function handleDownloadAll() {
    if (!isOnline || running || !semester) return;
    setConfirmClear(false);
    void startOfflineJob(jobKey, semesterItems);
  }

  async function handleClear() {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    clearOfflineJob(jobKey);
    await clearAll();
    setEstimate(await getStorageEstimate());
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm dark:bg-black/60"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="offline-mode-title"
        >
          <motion.aside
            initial={{ x: 32, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 32, opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-grid-line bg-surface p-5 shadow-card sm:p-6"
          >
            <div className="mb-4 flex items-start justify-between gap-3 border-b border-grid-line pb-3">
              <div>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-blueprint">
                  [ STOCKAGE LOCAL • {semCode} ]
                </span>
                <h2
                  id="offline-mode-title"
                  className="mt-1 font-pixel text-lg font-bold uppercase text-ink"
                >
                  Mode hors-ligne
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer le panneau hors-ligne"
                className="rounded-[3px] border border-grid-line bg-paper p-2 text-slate-body transition-colors hover:border-blueprint hover:text-blueprint"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!supported ? (
              <p className="font-mono text-xs text-slate-body">
                Le stockage hors-ligne n&apos;est pas disponible sur ce navigateur.
              </p>
            ) : (
              <div className="space-y-4">
                {/* Status */}
                <section className="rounded-[3px] border border-grid-line bg-paper p-3.5">
                  <p className="font-mono text-xs font-semibold text-ink">
                    <span className="tabular-nums text-blueprint">
                      {stats.cachedCount} / {stats.total}
                    </span>{" "}
                    fichiers {semCode} disponibles hors-ligne{" "}
                    <span className="text-slate-meta">
                      (~{formatBytes(stats.cachedBytes)})
                    </span>
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-300"
                      style={{
                        width: `${stats.total > 0 ? Math.round((stats.cachedCount / stats.total) * 100) : 0}%`,
                      }}
                    />
                  </div>
                  <ul className="mt-2.5 space-y-1 font-mono text-[11px] text-slate-body">
                    <li>
                      Sur cet appareil : {entries.length} PDF • {formatBytes(totalBytes)}
                    </li>
                    {estimate && (
                      <li>
                        Stockage du navigateur : {formatBytes(estimate.usage)} utilisés
                        {estimate.quota > 0 && <> / {formatBytes(estimate.quota)} disponibles</>}
                      </li>
                    )}
                    {persisted && (
                      <li className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <ShieldCheck className="h-3 w-3" />
                        Stockage persistant activé
                      </li>
                    )}
                  </ul>
                </section>

                {/* Download all */}
                <section className="rounded-[3px] border border-blueprint/35 bg-paper p-3.5">
                  {running && job ? (
                    <>
                      <p className="font-mono text-xs font-semibold text-ink" aria-live="polite">
                        Téléchargement : {job.done + job.failed} / {job.total}…
                      </p>
                      <div
                        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={progressPct}
                      >
                        <div
                          className="h-full bg-blueprint transition-all duration-300"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => cancelOfflineJob(jobKey)}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-[3px] border border-grid-line bg-surface px-3 py-1.5 font-mono text-[11px] font-semibold text-ink hover:border-red-500 hover:text-red-600"
                      >
                        <X className="h-3.5 w-3.5" />
                        Annuler
                      </button>
                    </>
                  ) : stats.remainingCount === 0 && stats.total > 0 ? (
                    <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                      Tout le {semCode} est disponible hors-ligne.
                    </p>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={!isOnline || stats.total === 0}
                        title={isOnline ? undefined : OFFLINE_REQUIRED_MESSAGE}
                        onClick={handleDownloadAll}
                        data-tour="offline-download-all"
                        className="inline-flex w-full items-center justify-center gap-2 rounded-[3px] border border-blueprint bg-blueprint px-3.5 py-2.5 font-mono text-xs font-semibold text-white shadow-blueprint-sm transition-colors hover:bg-blueprint-hover disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isOnline ? (
                          <HardDriveDownload className="h-4 w-4" />
                        ) : (
                          <WifiOff className="h-4 w-4" />
                        )}
                        Tout télécharger ({semCode})
                      </button>
                      <p className="mt-2 font-mono text-[11px] text-slate-meta">
                        {isOnline
                          ? `${stats.remainingCount} fichier(s) • ~${formatBytes(stats.remainingBytes)} à télécharger. Rien n'est téléchargé sans votre accord.`
                          : `${OFFLINE_REQUIRED_MESSAGE} pour télécharger de nouveaux fichiers.`}
                      </p>
                    </>
                  )}

                  {job && !job.running && (job.done > 0 || job.failed > 0 || job.cancelled) && (
                    <p className="mt-2 font-mono text-[11px] text-slate-body">
                      {job.cancelled ? "Téléchargement annulé — " : "Terminé — "}
                      {job.done} enregistré(s)
                      {job.failed > 0 && (
                        <span className="text-red-600 dark:text-red-400">
                          {" "}• {job.failed} échec(s){job.lastError ? ` : ${job.lastError}` : ""}
                        </span>
                      )}
                    </p>
                  )}
                </section>

                {/* Clear */}
                <section className="rounded-[3px] border border-grid-line bg-paper p-3.5">
                  <button
                    type="button"
                    disabled={running || entries.length === 0}
                    onClick={() => void handleClear()}
                    className={`inline-flex items-center gap-1.5 rounded-[3px] border px-3 py-1.5 font-mono text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      confirmClear
                        ? "border-red-500 bg-red-600 text-white"
                        : "border-grid-line bg-surface text-red-600 hover:border-red-500 dark:text-red-400"
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {confirmClear
                      ? `Confirmer : supprimer ${entries.length} PDF ?`
                      : "Vider le cache PDF"}
                  </button>
                  {confirmClear && (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="ml-2 font-mono text-[11px] text-slate-meta hover:text-ink"
                    >
                      Annuler
                    </button>
                  )}
                  <p className="mt-2 font-mono text-[11px] text-slate-meta">
                    Libère l&apos;espace du téléphone. Vous pourrez re-télécharger les
                    cours à tout moment.
                  </p>
                </section>

                {showIosNote && (
                  <section className="flex gap-2 rounded-[3px] border border-blueprint/30 bg-blueprint-tint/50 p-3 font-mono text-[11px] leading-relaxed text-ink">
                    <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-blueprint" />
                    <p>
                      <strong>iPhone / iPad :</strong> utilisez{" "}
                      <em>Partager → « Ajouter à l&apos;écran d&apos;accueil »</em> et
                      ouvrez l&apos;app depuis l&apos;icône. Safari peut sinon effacer
                      les fichiers hors-ligne après quelques jours sans visite.
                    </p>
                  </section>
                )}

                {running && (
                  <p className="inline-flex items-center gap-1.5 font-mono text-[10px] text-slate-meta">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Vous pouvez fermer ce panneau : le téléchargement continue.
                  </p>
                )}
              </div>
            )}
            {onReplayTour && (
              <div className="mt-auto pt-4 text-center">
                <button
                  type="button"
                  onClick={onReplayTour}
                  className="font-mono text-[10px] text-slate-meta underline-offset-2 transition-colors hover:text-blueprint hover:underline"
                >
                  Revoir le guide
                </button>
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
