"use client";

import React from "react";
import { Ban, Check, Copy, RefreshCw, Trash2 } from "lucide-react";
import { formatDateTimeFr } from "@/components/admin/formatDate";
import type { ActivityLog } from "@/lib/types";

interface AdminLogsTabProps {
  logs: ActivityLog[];
  bannedSet: Set<string>;
  copiedId: string | null;
  busy: boolean;
  canDeleteFiles: boolean;
  canBanDevices: boolean;
  onRefresh: () => void;
  onCopyDeviceId: (id: string) => void;
  onDeleteFile: (resourceId: string) => void;
  onSelectBanDevice: (deviceId: string) => void;
}

export function AdminLogsTab({
  logs,
  bannedSet,
  copiedId,
  busy,
  canDeleteFiles,
  canBanDevices,
  onRefresh,
  onCopyDeviceId,
  onDeleteFile,
  onSelectBanDevice,
}: AdminLogsTabProps) {
  return (
    <section className="rounded-[4px] border border-grid-line bg-surface p-4 sm:p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
          Journaux silencieux des envois (`activity_logs`)
        </h2>
        <button
          type="button"
          onClick={onRefresh}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-[3px] border border-grid-line bg-paper px-3 py-1.5 font-mono text-xs font-medium text-blueprint hover:border-blueprint"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
          Actualiser
        </button>
      </div>

      {logs.length === 0 ? (
        <p className="py-8 text-center font-mono text-xs text-slate-meta">
          Aucune activité enregistrée pour le moment.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-grid-line bg-paper text-[10px] uppercase tracking-wider text-slate-meta">
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Document</th>
                <th className="px-3 py-2.5">Module / Branche</th>
                <th className="px-3 py-2.5">Device ID</th>
                <th className="px-3 py-2.5">IP (Méta)</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-grid-line">
              {logs.map((log) => {
                const isBanned = bannedSet.has(log.device_id);
                return (
                  <tr key={log.id} className="hover:bg-paper/70">
                    <td className="whitespace-nowrap px-3 py-2.5 text-[11px] text-slate-meta">
                      {formatDateTimeFr(log.created_at)}
                    </td>
                    <td className="max-w-[220px] truncate px-3 py-2.5 font-semibold text-ink">
                      {log.file_name}
                    </td>
                    <td className="px-3 py-2.5 text-[11px]">
                      <span className="font-bold text-blueprint">
                        {log.semester_code}
                      </span>{" "}
                      • {log.module_name} ({log.category})
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => onCopyDeviceId(log.device_id)}
                        className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] ${
                          isBanned
                            ? "border-red-400 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                            : "border-grid-line bg-paper text-ink"
                        }`}
                        title="Copier le Device ID"
                      >
                        <span>{log.device_id.slice(0, 14)}…</span>
                        {copiedId === log.device_id ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3 text-slate-meta" />
                        )}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[11px] text-slate-meta">
                      {log.ip_address ?? "-"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canDeleteFiles && log.resource_id && log.resource_exists && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onDeleteFile(log.resource_id!)}
                            className="inline-flex items-center gap-1 rounded-[2px] border border-red-300 bg-red-50 px-2 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-900/50"
                          >
                            <Trash2 className="h-3 w-3" />
                            Supprimer le fichier
                          </button>
                        )}
                        {canBanDevices && !isBanned && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onSelectBanDevice(log.device_id)}
                            className="inline-flex items-center gap-1 rounded-[2px] border border-slate-900 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white hover:border-red-700 hover:bg-red-700 dark:border-slate-700 dark:bg-slate-800"
                          >
                            <Ban className="h-3 w-3" />
                            Bannir l&apos;appareil (Device ID)
                          </button>
                        )}
                        {isBanned && (
                          <span className="rounded-[2px] bg-red-600 px-2 py-1 text-[10px] font-bold text-white">
                            BANNI
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
