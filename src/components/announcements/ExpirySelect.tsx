"use client";

import React from "react";
import { Clock } from "lucide-react";
import {
  EXPIRY_PRESET_OPTIONS,
  type ExpiryPreset,
  formatExpiryFr,
  isAnnouncementExpired,
} from "@/lib/announcements";

interface ExpirySelectProps {
  preset: ExpiryPreset;
  onPresetChange: (preset: ExpiryPreset) => void;
  customInput: string;
  onCustomInputChange: (value: string) => void;
  disabled?: boolean;
  showKeep?: boolean;
  currentExpiresAt?: string | null;
}

function getKeepLabel(currentExpiresAt: string | null | undefined): string {
  if (!currentExpiresAt) {
    return "Conserver (permanent)";
  }
  const formatted = formatExpiryFr(currentExpiresAt);
  if (isAnnouncementExpired({ expires_at: currentExpiresAt })) {
    return `Conserver (expirée le ${formatted})`;
  }
  return `Conserver (expire le ${formatted})`;
}

export function ExpirySelect({
  preset,
  onPresetChange,
  customInput,
  onCustomInputChange,
  disabled = false,
  showKeep = false,
  currentExpiresAt = null,
}: ExpirySelectProps) {
  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-meta">
        <Clock className="h-3.5 w-3.5 text-blueprint" />
        <span>Durée de visibilité</span>
      </label>

      <select
        disabled={disabled}
        value={preset}
        onChange={(e) => onPresetChange(e.target.value as ExpiryPreset)}
        className="w-full rounded-[3px] border border-grid-line bg-paper px-3 py-2 font-mono text-xs text-ink focus:border-blueprint focus:outline-none disabled:opacity-60"
      >
        {showKeep && (
          <option value="keep">{getKeepLabel(currentExpiresAt)}</option>
        )}
        {EXPIRY_PRESET_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      {preset === "custom" && (
        <div className="space-y-1">
          <input
            type="datetime-local"
            required
            disabled={disabled}
            value={customInput}
            onChange={(e) => onCustomInputChange(e.target.value)}
            className="w-full rounded-[3px] border border-grid-line bg-paper px-3 py-2 font-mono text-xs text-ink focus:border-blueprint focus:outline-none disabled:opacity-60"
          />
          <p className="font-mono text-[10px] text-slate-meta">
            Heure du Maroc (max 365 jours)
          </p>
        </div>
      )}
    </div>
  );
}
