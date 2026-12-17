"use client";

import React, { useMemo } from "react";
import { Check, HardDriveDownload, Loader2 } from "lucide-react";
import { formatBytes } from "@/components/PdfPreviewModal";
import {
  cancelOfflineJob,
  startOfflineJob,
  useOfflineJob,
  useOfflinePdfs,
} from "@/lib/offline-pdfs";
import { OFFLINE_REQUIRED_MESSAGE } from "@/lib/use-online-status";
import type { Module, PublicResource } from "@/lib/types";

interface ModuleOfflineButtonProps {
  moduleItem: Module;
  semesterCode: string;
  resources: PublicResource[];
  size?: "sm" | "md";
}

export function moduleJobKey(moduleId: string): string {
  return `module:${moduleId}`;
}

/** Compact "download this module for offline use" control with live progress. */
export function ModuleOfflineButton({
  moduleItem,
  semesterCode,
  resources,
  size = "sm",
}: ModuleOfflineButtonProps) {
  const { supported, savedIds, isOnline } = useOfflinePdfs();
  const job = useOfflineJob(moduleJobKey(moduleItem.id));

  const { cachedCount, remainingBytes } = useMemo(() => {
    let cached = 0;
    let remaining = 0;
    for (const r of resources) {
      if (savedIds.has(r.id)) cached++;
      else remaining += Number(r.file_size_bytes) || 0;
    }
    return { cachedCount: cached, remainingBytes: remaining };
  }, [resources, savedIds]);

  if (!supported || resources.length === 0) return null;

  const total = resources.length;
  const allCached = cachedCount === total;
  const running = Boolean(job?.running);
  const textSize = size === "sm" ? "text-[10px]" : "text-[11px]";
  const pad = size === "sm" ? "px-2 py-1" : "px-2.5 py-1.5";

  const stop = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  if (allCached && !running) {
    return (
      <span
        title={`Les ${total} PDF de ce module sont disponibles hors-ligne`}
        className={`inline-flex items-center gap-1 rounded-[3px] border border-emerald-400 bg-emerald-50 ${pad} font-mono ${textSize} font-semibold text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300`}
      >
        <Check className="h-3 w-3" />
        Hors-ligne ✓
      </span>
    );
  }

  if (running) {
    return (
      <button
        type="button"
        onClick={(e) => {
          stop(e);
          cancelOfflineJob(moduleJobKey(moduleItem.id));
        }}
        onKeyDown={stop}
        title="Téléchargement en cours — cliquer pour annuler"
        aria-label={`Annuler le téléchargement hors-ligne (${cachedCount} sur ${total})`}
        className={`inline-flex items-center gap-1 rounded-[3px] border border-blueprint/50 bg-blueprint-tint ${pad} font-mono ${textSize} font-semibold tabular-nums text-blueprint`}
      >
        <Loader2 className="h-3 w-3 animate-spin" />
        {cachedCount}/{total}
      </button>
    );
  }

  const disabled = !isOnline;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => {
        stop(e);
        if (disabled) return;
        void startOfflineJob(
          moduleJobKey(moduleItem.id),
          resources.map((resource) => ({
            resource,
            context: { moduleName: moduleItem.name, semesterCode },
          }))
        );
      }}
      onKeyDown={stop}
      title={
        disabled
          ? OFFLINE_REQUIRED_MESSAGE
          : `Télécharger ${total - cachedCount} PDF pour le mode hors-ligne (~${formatBytes(remainingBytes)})`
      }
      className={`inline-flex items-center gap-1 rounded-[3px] border border-grid-line bg-paper ${pad} font-mono ${textSize} font-semibold text-slate-body transition-colors hover:border-blueprint hover:text-blueprint disabled:cursor-not-allowed disabled:opacity-50`}
    >
      <HardDriveDownload className="h-3 w-3" />
      <span>Hors-ligne</span>
      {cachedCount > 0 && (
        <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
          {cachedCount}/{total}
        </span>
      )}
      {job && !job.running && job.failed > 0 && (
        <span className="text-red-600 dark:text-red-400" title={job.lastError ?? undefined}>
          !
        </span>
      )}
    </button>
  );
}
