"use client";

import React from "react";
import { Check, CloudOff, FileText, Search, X } from "lucide-react";
import { formatBytes } from "@/components/PdfPreviewModal";
import { useOfflinePdfs } from "@/lib/offline-pdfs";
import { OFFLINE_REQUIRED_MESSAGE } from "@/lib/use-online-status";
import type { Module, PublicResource, ResourceCategory, Semester } from "@/lib/types";

const SEARCH_CATEGORIES: Array<"Tous" | ResourceCategory> = [
  "Tous",
  "Cours",
  "TD",
  "Exercices",
  "Examens",
];

interface ResourceSearchBarProps {
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  searchCategory: "Tous" | ResourceCategory;
  onSearchCategoryChange: (c: "Tous" | ResourceCategory) => void;
  searchAllSemesters: boolean;
  onSearchAllSemestersChange: (checked: boolean) => void;
}

export function ResourceSearchBar({
  searchQuery,
  onSearchQueryChange,
  searchCategory,
  onSearchCategoryChange,
  searchAllSemesters,
  onSearchAllSemestersChange,
}: ResourceSearchBarProps) {
  return (
    <div className="mt-6 rounded-[4px] border border-grid-line bg-surface p-3 shadow-card">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-blueprint" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          placeholder="Rechercher un cours, TD, exercice, examen, module (ex: Analyse, Pointeurs, S1)..."
          className="w-full rounded-[3px] border border-grid-line bg-paper py-2.5 pl-9 pr-9 font-mono text-xs text-ink outline-none placeholder:text-slate-meta focus:border-blueprint sm:text-[13px]"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchQueryChange("")}
            aria-label="Effacer la recherche"
            className="absolute right-2.5 text-slate-meta hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {SEARCH_CATEGORIES.map((cat) => {
            const active = searchCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onSearchCategoryChange(cat)}
                className={`rounded-[2px] border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  active
                    ? "border-blueprint bg-blueprint text-white"
                    : "border-grid-line bg-paper text-slate-body hover:border-blueprint/60"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <label className="flex cursor-pointer items-center gap-1.5 font-mono text-[11px] text-slate-body">
          <input
            type="checkbox"
            checked={searchAllSemesters}
            onChange={(e) => onSearchAllSemestersChange(e.target.checked)}
            className="accent-blueprint"
          />
          Tous les semestres
        </label>
      </div>
    </div>
  );
}

interface ResourceSearchPanelProps {
  isSearchActive: boolean;
  results: PublicResource[];
  modulesById: Map<string, Module>;
  semestersById: Map<string, Semester>;
  onReset: () => void;
  onSelectResource: (res: PublicResource) => void;
}

export function ResourceSearchPanel({
  isSearchActive,
  results,
  modulesById,
  semestersById,
  onReset,
  onSelectResource,
}: ResourceSearchPanelProps) {
  const { savedIds, isOnline } = useOfflinePdfs();
  if (!isSearchActive) return null;

  return (
    <section className="mb-10 rounded-[4px] border border-blueprint/40 bg-surface p-5 shadow-blueprint-sm">
      <div className="mb-3 flex items-center justify-between border-b border-grid-line pb-2.5">
        <span className="font-mono text-xs font-bold uppercase tracking-wider text-blueprint">
          Résultats instantanés ({results.length})
        </span>
        <button
          type="button"
          onClick={onReset}
          className="font-mono text-[11px] text-slate-meta hover:text-blueprint"
        >
          Réinitialiser
        </button>
      </div>

      {results.length === 0 ? (
        <p className="py-4 text-center font-mono text-xs text-slate-meta">
          Aucune ressource trouvée pour cette recherche.
        </p>
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {results.map((res) => {
            const mod = modulesById.get(res.module_id);
            const sem = mod ? semestersById.get(mod.semester_id) : null;
            const saved = savedIds.has(res.id);
            const unavailable = !isOnline && !saved;
            return (
              <button
                key={res.id}
                type="button"
                onClick={() => onSelectResource(res)}
                disabled={unavailable}
                title={unavailable ? "Non téléchargé — " + OFFLINE_REQUIRED_MESSAGE : undefined}
                className="flex items-start gap-3 rounded-[3px] border border-grid-line bg-paper/70 p-3 text-left transition-all hover:border-blueprint hover:bg-blueprint-tint/35 disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:border-grid-line disabled:hover:bg-paper/70"
              >
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-blueprint" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-blueprint">
                    <span>{sem?.code}</span>
                    <span>•</span>
                    <span>{mod?.name}</span>
                    <span>•</span>
                    <span className="rounded-[2px] bg-blueprint-tint px-1.5 py-0.5 font-bold">
                      {res.category}
                    </span>
                  </div>
                  <p className="mt-1 truncate font-mono text-xs font-semibold text-ink">
                    {res.title}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono text-[10px] text-slate-meta">
                    <span>
                      {formatBytes(res.file_size_bytes)} • Par {res.uploader_name}
                    </span>
                    {saved && (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                        <Check className="h-2.5 w-2.5" />
                        Hors-ligne
                      </span>
                    )}
                    {unavailable && (
                      <span className="inline-flex items-center gap-0.5 font-semibold">
                        <CloudOff className="h-2.5 w-2.5" />
                        Non téléchargé
                      </span>
                    )}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
