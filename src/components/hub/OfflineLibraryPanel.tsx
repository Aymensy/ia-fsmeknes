"use client";

import React, { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  HardDriveDownload,
  Trash2,
  WifiOff,
} from "lucide-react";
import { formatBytes } from "@/components/PdfPreviewModal";
import { useOfflinePdfs } from "@/lib/offline-pdfs";
import type { PublicResource } from "@/lib/types";

interface OfflineLibraryPanelProps {
  onPreviewResource: (resource: PublicResource) => void;
}

export function OfflineLibraryPanel({
  onPreviewResource,
}: OfflineLibraryPanelProps) {
  const { entries, isOnline, totalBytes, remove, clearAll } = useOfflinePdfs();
  const [collapsed, setCollapsed] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  if (entries.length === 0 && isOnline) {
    return null;
  }

  return (
    <section
      aria-label="Mes PDFs hors ligne"
      className="mb-8 rounded-[4px] border border-blueprint/35 bg-surface p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <HardDriveDownload className="h-4 w-4 text-blueprint" />
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
            Bibliothèque Hors Ligne
          </h2>
          <span className="rounded-[2px] border border-blueprint/30 bg-blueprint-tint px-2 py-0.5 font-mono text-[10px] font-semibold text-blueprint">
            {entries.length} PDF(s) • {formatBytes(totalBytes)}
          </span>
          {!isOnline && (
            <span className="inline-flex items-center gap-1 rounded-[2px] bg-amber-500 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-950">
              <WifiOff className="h-3 w-3" />
              Mode hors ligne actif
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (!confirmClear) {
                  setConfirmClear(true);
                  return;
                }
                setConfirmClear(false);
                void clearAll();
              }}
              onBlur={() => setConfirmClear(false)}
              className={`rounded-[2px] border px-2.5 py-1 font-mono text-[10px] font-semibold ${
                confirmClear
                  ? "border-red-500 bg-red-600 text-white"
                  : "border-grid-line bg-paper text-red-600 hover:border-red-500 dark:text-red-400"
              }`}
            >
              {confirmClear ? "Confirmer la suppression ?" : "Tout vider"}
            </button>
          )}
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="inline-flex items-center gap-1 rounded-[2px] border border-grid-line bg-paper px-2.5 py-1 font-mono text-[10px] font-semibold text-blueprint hover:border-blueprint"
            >
              {collapsed ? (
                <>
                  Afficher <ChevronDown className="h-3 w-3" />
                </>
              ) : (
                <>
                  Masquer <ChevronUp className="h-3 w-3" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="mt-2 font-mono text-[11px] text-slate-meta">
          Vous êtes hors ligne et aucun PDF n&apos;a encore été sauvegardé sur cet
          appareil. Une fois reconnecté, ouvrez un PDF ou utilisez « Mode hors-ligne »
          pour télécharger les cours d&apos;un module ou du semestre.
        </p>
      ) : (
        !collapsed && (
          <div className="mt-3 grid gap-2 md:grid-cols-2">
            {entries.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-[3px] border border-grid-line bg-paper p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-blueprint">
                    {item.semester_code && <span>{item.semester_code}</span>}
                    {item.semester_code && item.module_name && <span>•</span>}
                    {item.module_name && (
                      <span className="truncate">{item.module_name}</span>
                    )}
                    <span>•</span>
                    <span className="rounded-[2px] bg-blueprint-tint px-1.5 py-0.5 font-bold">
                      {item.category}
                    </span>
                  </div>
                  <p className="mt-1 truncate font-mono text-xs font-semibold text-ink">
                    {item.title}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-meta">
                    {formatBytes(item.file_size_bytes)} • Disponible hors connexion
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onPreviewResource({
                        id: item.id,
                        module_id: item.module_id,
                        category: item.category,
                        title: item.title,
                        uploader_name: item.uploader_name,
                        file_url: item.file_url,
                        storage_path: item.storage_path,
                        file_size_bytes: item.file_size_bytes,
                        created_at: item.created_at,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-[3px] border border-blueprint bg-blueprint px-2.5 py-1.5 font-mono text-[10px] font-semibold text-white hover:bg-blueprint-hover"
                  >
                    <Eye className="h-3 w-3" />
                    Ouvrir
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(item.id, item.file_url)}
                    aria-label={`Retirer ${item.title} du stockage hors ligne`}
                    title="Retirer du mode hors ligne"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-grid-line bg-surface text-red-600 hover:border-red-500 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </section>
  );
}
