"use client";

import React from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { formatDateTimeFr } from "@/components/admin/formatDate";
import type { BannedDevice } from "@/lib/types";

interface AdminBansTabProps {
  bans: BannedDevice[];
  busy: boolean;
  onUnban: (deviceId: string) => void;
}

export function AdminBansTab({ bans, busy, onUnban }: AdminBansTabProps) {
  return (
    <section className="rounded-[4px] border border-grid-line bg-surface p-4 sm:p-6">
      <h2 className="mb-4 font-mono text-xs font-bold uppercase tracking-wider text-ink">
        Appareils bannis (`banned_devices`)
      </h2>
      {bans.length === 0 ? (
        <p className="py-8 text-center font-mono text-xs text-slate-meta">
          Aucun appareil banni actuellement.
        </p>
      ) : (
        <div className="space-y-2.5">
          {bans.map((ban) => (
            <div
              key={ban.device_id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[3px] border border-red-200 bg-red-50/40 p-3.5 font-mono text-xs dark:border-red-800/70 dark:bg-red-950/30"
            >
              <div>
                <p className="font-bold text-red-800 dark:text-red-300">{ban.device_id}</p>
                <p className="mt-0.5 text-[11px] text-slate-body">
                  Motif : {ban.reason} • {formatDateTimeFr(ban.created_at)}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => onUnban(ban.device_id)}
                className="inline-flex items-center gap-1.5 rounded-[3px] border border-blueprint bg-surface px-3 py-1.5 text-xs font-semibold text-blueprint hover:bg-blueprint hover:text-white"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Débannir
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

interface BanDeviceModalProps {
  deviceId: string | null;
  banReason: string;
  onReasonChange: (v: string) => void;
  purgeFiles: boolean;
  onPurgeFilesChange: (checked: boolean) => void;
  canPurgeFiles: boolean;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function BanDeviceModal({
  deviceId,
  banReason,
  onReasonChange,
  purgeFiles,
  onPurgeFilesChange,
  canPurgeFiles,
  busy,
  onCancel,
  onSubmit,
}: BanDeviceModalProps) {
  if (!deviceId) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bannir l'appareil"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm dark:bg-black/70"
    >
      <form
        onSubmit={onSubmit}
        className="glass-blueprint w-full max-w-md rounded-[4px] p-6"
      >
        <div className="mb-3 flex items-center gap-2 font-mono text-xs font-bold uppercase text-red-700 dark:text-red-400">
          <ShieldAlert className="h-4 w-4" />
          Bannir l&apos;appareil (Device ID)
        </div>
        <p className="mb-3 rounded-[2px] bg-paper px-2.5 py-1.5 font-mono text-xs font-semibold text-ink">
          {deviceId}
        </p>
        <label className="mb-1 block font-mono text-[11px] font-semibold text-slate-body">
          Motif du bannissement
        </label>
        <input
          type="text"
          required
          value={banReason}
          onChange={(e) => onReasonChange(e.target.value)}
          className="mb-3 w-full rounded-[3px] border border-grid-line bg-surface px-3 py-2 font-mono text-xs text-ink"
        />
        {canPurgeFiles && (
          <label className="mb-5 flex cursor-pointer items-center gap-2 font-mono text-xs text-ink">
            <input
              type="checkbox"
              checked={purgeFiles}
              onChange={(e) => onPurgeFilesChange(e.target.checked)}
              className="accent-red-600"
            />
            Supprimer aussi tous les fichiers envoyés par cet appareil
          </label>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[3px] border border-grid-line bg-surface px-4 py-2 font-mono text-xs text-ink"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-[3px] border border-red-600 bg-red-600 px-4 py-2 font-mono text-xs font-semibold text-white hover:bg-red-700"
          >
            Confirmer le bannissement
          </button>
        </div>
      </form>
    </div>
  );
}
