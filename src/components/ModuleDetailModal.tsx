"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpen,
  Check,
  CheckSquare,
  CloudOff,
  Download,
  Eye,
  FileText,
  FolderOpen,
  HardDriveDownload,
  Loader2,
  Plus,
  Square,
  X,
} from "lucide-react";
import { ModuleSchematic } from "@/components/BlueprintIcons";
import {
  formatBytes,
  safePdfFileName,
  triggerBlobDownload,
} from "@/components/PdfPreviewModal";
import { ModuleOfflineButton } from "@/components/offline/ModuleOfflineButton";
import { fetchAndCachePdf, useOfflinePdfs } from "@/lib/offline-pdfs";
import { OFFLINE_REQUIRED_MESSAGE } from "@/lib/use-online-status";
import { useRevisionChecklist } from "@/lib/revision-checklist";
import type { Module, PublicResource, ResourceCategory } from "@/lib/types";

interface ModuleDetailModalProps {
  moduleItem: Module | null;
  semesterCode: string;
  resources: PublicResource[];
  onClose: () => void;
  onPreviewResource: (resource: PublicResource) => void;
  onRequestUpload: (moduleId: string, category: ResourceCategory) => void;
}

const BRANCHES: ResourceCategory[] = ["Cours", "TD", "Exercices", "Examens"];

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Africa/Casablanca",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function ModuleDetailModal({
  moduleItem,
  semesterCode,
  resources,
  onClose,
  onPreviewResource,
  onRequestUpload,
}: ModuleDetailModalProps) {
  const [activeCategory, setActiveCategory] =
    useState<ResourceCategory>("Cours");
  const { isReviewed, toggleReviewed, clearIds } = useRevisionChecklist();
  const {
    supported: offlineSupported,
    isOnline,
    savedIds: offlineSavedIds,
    busyId: offlineBusyId,
    errorMsg: offlineError,
    clearError: clearOfflineError,
    save: saveOffline,
    remove: removeOffline,
  } = useOfflinePdfs();

  if (!moduleItem) return null;

  const moduleResources = resources.filter(
    (r) => r.module_id === moduleItem.id
  );
  const categoryResources = moduleResources.filter(
    (r) => r.category === activeCategory
  );
  const reviewedInModuleCount = moduleResources.filter((r) =>
    isReviewed(r.id)
  ).length;
  const reviewedInModulePct =
    moduleResources.length > 0
      ? Math.round((reviewedInModuleCount / moduleResources.length) * 100)
      : 0;

  async function handleDirectDownload(item: PublicResource) {
    // Downloading also saves the PDF in ia-pdfs-v1 for offline reading
    const res = await fetchAndCachePdf(item, {
      moduleName: moduleItem?.name ?? "",
      semesterCode,
    });
    if (res.ok) {
      triggerBlobDownload(res.blob, safePdfFileName(item.title));
    } else if (navigator.onLine) {
      window.open(item.file_url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-3 backdrop-blur-md dark:bg-black/70 sm:p-6"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={`Ressources du module ${moduleItem.name}`}
      >
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => e.stopPropagation()}
          className="glass-blueprint flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-[4px]"
        >
          {/* Module Header */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-grid-line bg-surface/90 px-5 py-4 sm:px-7">
            <div className="flex items-center gap-4">
              <div className="hidden rounded-[3px] border border-grid-line bg-paper p-2 sm:block">
                <ModuleSchematic code={moduleItem.code} name={moduleItem.name} />
              </div>
              <div>
                <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-widest text-blueprint">
                  <span>[ {semesterCode} ]</span>
                  <span>•</span>
                  <span>{moduleItem.code}</span>
                </div>
                <h2 className="mt-1 font-pixel text-lg font-bold uppercase text-ink sm:text-xl">
                  {moduleItem.name}
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <ModuleOfflineButton
                moduleItem={moduleItem}
                semesterCode={semesterCode}
                resources={moduleResources}
                size="md"
              />
              <button
                type="button"
                disabled={!isOnline}
                title={isOnline ? undefined : OFFLINE_REQUIRED_MESSAGE}
                onClick={() => onRequestUpload(moduleItem.id, activeCategory)}
                className="inline-flex items-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint px-3.5 py-2 font-mono text-xs font-semibold text-white shadow-blueprint-sm transition-all hover:bg-blueprint-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ajouter ({activeCategory})</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer le module"
                className="rounded-[3px] border border-grid-line bg-surface p-2 text-slate-body transition-colors hover:border-blueprint hover:text-blueprint"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Strict 4-Branch Switcher: Cours / TD / Exercices / Examens */}
          <div className="border-b border-grid-line bg-paper/90 px-5 py-3 sm:px-7">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {BRANCHES.map((branch) => {
                const count = moduleResources.filter(
                  (r) => r.category === branch
                ).length;
                const active = activeCategory === branch;
                return (
                  <button
                    key={branch}
                    type="button"
                    onClick={() => setActiveCategory(branch)}
                    className={`relative flex items-center justify-center gap-1.5 rounded-[3px] border px-2 py-2.5 font-mono text-xs font-semibold transition-all ${
                      active
                        ? "border-blueprint bg-blueprint text-white shadow-blueprint-sm"
                        : "border-grid-line bg-surface text-slate-body hover:border-blueprint/60 hover:text-ink"
                    }`}
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>{branch}</span>
                    <span
                      className={`rounded-[2px] px-1.5 py-0.5 text-[10px] ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-blueprint-tint text-blueprint"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Resource List */}
          <div className="flex-1 overflow-y-auto bg-paper/60 p-5 sm:p-7">
            {moduleResources.length > 0 && (
              <div className="mb-4 rounded-[3px] border border-grid-line bg-surface px-3.5 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="font-semibold text-ink">
                    Révision locale :{" "}
                    <strong className="text-blueprint">
                      {reviewedInModuleCount} / {moduleResources.length}
                    </strong>{" "}
                    révisé(s) ({reviewedInModulePct}%)
                  </span>
                  {reviewedInModuleCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        clearIds(moduleResources.map((r) => r.id))
                      }
                      className="text-[10px] font-semibold text-slate-meta hover:text-blueprint"
                    >
                      Réinitialiser
                    </button>
                  )}
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-paper">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${reviewedInModulePct}%` }}
                  />
                </div>
              </div>
            )}

            {offlineError && (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-[3px] border border-red-400 bg-red-50 px-3 py-2 font-mono text-[11px] text-red-700 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200">
                <span>{offlineError}</span>
                <button
                  type="button"
                  onClick={clearOfflineError}
                  aria-label="Fermer le message"
                  className="shrink-0 font-bold"
                >
                  ×
                </button>
              </div>
            )}

            <AnimatePresence mode="wait">
              <motion.div
                key={activeCategory}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                {categoryResources.length === 0 ? (
                  <div className="blueprint-grid flex flex-col items-center justify-center rounded-[3px] border border-dashed border-grid-line bg-surface/80 px-6 py-12 text-center">
                    <FolderOpen className="mb-3 h-9 w-9 text-blueprint/70" />
                    <p className="font-mono text-sm font-semibold text-ink">
                      Aucun document dans la branche « {activeCategory} »
                    </p>
                    <p className="mt-1 max-w-md font-serif text-sm text-slate-body">
                      Soyez le premier à aider vos camarades en ajoutant un
                      fichier PDF ou des photos converties automatiquement.
                    </p>
                    <button
                      type="button"
                      disabled={!isOnline}
                      title={isOnline ? undefined : OFFLINE_REQUIRED_MESSAGE}
                      onClick={() =>
                        onRequestUpload(moduleItem.id, activeCategory)
                      }
                      className="mt-4 inline-flex items-center gap-2 rounded-[3px] border border-blueprint bg-blueprint px-4 py-2 font-mono text-xs font-semibold text-white shadow-blueprint-sm hover:bg-blueprint-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Partager dans « {activeCategory} »
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {categoryResources.map((res) => {
                      const reviewed = isReviewed(res.id);
                      const isSavedOffline = offlineSavedIds.has(res.id);
                      const isOfflineBusy = offlineBusyId === res.id;
                      const unavailableOffline = !isOnline && !isSavedOffline;

                      return (
                        <div
                          key={res.id}
                          className={`group flex flex-col justify-between gap-3 rounded-[3px] border border-grid-line bg-surface p-3.5 transition-all hover:border-blueprint sm:flex-row sm:items-center ${
                            unavailableOffline ? "opacity-60" : ""
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <button
                              type="button"
                              aria-pressed={reviewed}
                              aria-label={
                                reviewed
                                  ? `Marquer ${res.title} comme non révisé`
                                  : `Marquer ${res.title} comme révisé`
                              }
                              title={
                                reviewed ? "Marqué révisé" : "Marquer révisé"
                              }
                              onClick={() => toggleReviewed(res.id)}
                              className={`mt-1 shrink-0 rounded-[2px] p-1 transition-colors ${
                                reviewed
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-slate-meta hover:text-blueprint"
                              }`}
                            >
                              {reviewed ? (
                                <CheckSquare className="h-4 w-4" />
                              ) : (
                                <Square className="h-4 w-4" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => onPreviewResource(res)}
                              disabled={unavailableOffline}
                              title={unavailableOffline ? "Non téléchargé — " + OFFLINE_REQUIRED_MESSAGE : undefined}
                              className="flex min-w-0 flex-1 items-start gap-3 text-left disabled:cursor-not-allowed"
                            >
                              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border border-blueprint/25 bg-blueprint-tint text-blueprint">
                                <FileText className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <h3
                                    className={`truncate font-mono text-xs font-semibold group-hover:text-blueprint sm:text-[13px] ${
                                      reviewed
                                        ? "text-slate-body line-through decoration-emerald-500/60"
                                        : "text-ink"
                                    }`}
                                  >
                                    {res.title}
                                  </h3>
                                  {isSavedOffline && (
                                    <span
                                      title="Disponible hors-ligne sur cet appareil"
                                      className="inline-flex items-center gap-0.5 rounded-[2px] border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                                    >
                                      <Check className="h-2.5 w-2.5" />
                                      Hors-ligne
                                    </span>
                                  )}
                                  {unavailableOffline && (
                                    <span className="inline-flex items-center gap-0.5 rounded-[2px] border border-grid-line bg-paper px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-slate-meta">
                                      <CloudOff className="h-2.5 w-2.5" />
                                      Non téléchargé
                                    </span>
                                  )}
                                  {reviewed && (
                                    <span className="rounded-[2px] bg-emerald-100 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                      Révisé
                                    </span>
                                  )}
                                </div>
                                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-meta">
                                  <span>Par {res.uploader_name}</span>
                                  <span>•</span>
                                  <span>{formatBytes(res.file_size_bytes)}</span>
                                  <span>•</span>
                                  <span>{formatShortDate(res.created_at)}</span>
                                </p>
                              </div>
                            </button>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {offlineSupported && (
                              <button
                                type="button"
                                disabled={isOfflineBusy || unavailableOffline}
                                onClick={() => {
                                  if (isSavedOffline) {
                                    void removeOffline(res.id, res.file_url);
                                  } else {
                                    void saveOffline(res, {
                                      moduleName: moduleItem.name,
                                      semesterCode,
                                    });
                                  }
                                }}
                                aria-pressed={isSavedOffline}
                                title={
                                  isSavedOffline
                                    ? "Disponible hors ligne (cliquer pour retirer)"
                                    : "Sauvegarder pour lecture hors ligne"
                                }
                                className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1.5 font-mono text-[11px] font-medium transition-colors disabled:opacity-60 ${
                                  isSavedOffline
                                    ? "border-emerald-400 bg-emerald-50 text-emerald-800 hover:border-red-400 hover:text-red-700 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                    : "border-grid-line bg-paper text-slate-body hover:border-blueprint hover:text-blueprint"
                                }`}
                              >
                                {isOfflineBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : isSavedOffline ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  <HardDriveDownload className="h-3.5 w-3.5" />
                                )}
                                <span>Hors ligne</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onPreviewResource(res)}
                              disabled={unavailableOffline}
                              title={unavailableOffline ? OFFLINE_REQUIRED_MESSAGE : undefined}
                              className="inline-flex items-center gap-1.5 rounded-[3px] border border-grid-line bg-paper px-3 py-1.5 font-mono text-[11px] font-medium text-ink transition-colors hover:border-blueprint hover:text-blueprint disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Aperçu
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDirectDownload(res)}
                              disabled={unavailableOffline}
                              title={unavailableOffline ? OFFLINE_REQUIRED_MESSAGE : undefined}
                              className="inline-flex items-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint px-3 py-1.5 font-mono text-[11px] font-semibold text-white transition-colors hover:bg-blueprint-hover disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Download className="h-3.5 w-3.5" />
                              PDF
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
