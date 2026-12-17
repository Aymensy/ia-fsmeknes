"use client";

import React from "react";
import { AlertTriangle, HardDrive } from "lucide-react";
import type { StorageUsageStats } from "@/lib/types";

const QUOTA_MB = 1024;
const QUOTA_BYTES = QUOTA_MB * 1024 * 1024;

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(2);
}

export function AdminStorageMeter({ usage }: { usage: StorageUsageStats }) {
  const pct = Math.min(100, Math.max(0, (usage.total_bytes / QUOTA_BYTES) * 100));
  const isCritical = pct >= 95;
  const isWarning = pct >= 80 && !isCritical;

  const barColorClass = isCritical
    ? "bg-red-600"
    : isWarning
    ? "bg-amber-500"
    : "bg-blueprint";

  const containerBorderClass = isCritical
    ? "border-red-500/70 bg-red-50/40 dark:bg-red-950/30"
    : isWarning
    ? "border-amber-500/70 bg-amber-50/40 dark:bg-amber-950/30"
    : "border-grid-line bg-surface";

  const badgeTextClass = isCritical
    ? "text-red-600 dark:text-red-400"
    : isWarning
    ? "text-amber-700 dark:text-amber-400"
    : "text-blueprint";

  return (
    <section
      aria-label="Utilisation du stockage Supabase"
      className={`mb-6 rounded-[4px] border p-4 ${containerBorderClass}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-ink">
          <HardDrive className={`h-4 w-4 ${badgeTextClass}`} />
          <span>Stockage Supabase (Free Tier 1 Go)</span>
          {(isWarning || isCritical) && (
            <span
              className={`inline-flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[10px] font-bold ${
                isCritical
                  ? "bg-red-600 text-white"
                  : "bg-amber-500 text-slate-950"
              }`}
            >
              <AlertTriangle className="h-3 w-3" />
              {isCritical ? "CRITIQUE >= 95%" : "ALERTE >= 80%"}
            </span>
          )}
        </div>

        <div className="font-mono text-xs font-semibold tabular-nums text-ink">
          <span className={badgeTextClass}>{formatMb(usage.total_bytes)} Mo</span>{" "}
          <span className="text-slate-meta">/ {QUOTA_MB} Mo</span>{" "}
          <span className="text-slate-meta">({pct.toFixed(1)}%)</span>
        </div>
      </div>

      <div
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-paper"
      >
        <div
          className={`h-full transition-all duration-300 ${barColorClass}`}
          style={{ width: `${Math.max(pct, usage.total_bytes > 0 ? 1.5 : 0)}%` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-meta">
        <span>
          Total objets : <strong className="text-ink">{usage.object_count}</strong>
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <span>
            PDFs (`academic-files`) : {usage.academic_files_count} (
            {formatMb(usage.academic_files_bytes)} Mo)
          </span>
          <span>
            Médias (`announcement-media`) : {usage.announcement_media_count} (
            {formatMb(usage.announcement_media_bytes)} Mo)
          </span>
        </div>
      </div>
    </section>
  );
}
