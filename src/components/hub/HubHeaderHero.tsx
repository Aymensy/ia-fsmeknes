"use client";

import React from "react";
import Link from "next/link";
import { HardDriveDownload, Layers, Shield, UploadCloud, WifiOff } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { HeroBlueprintSchematic } from "@/components/BlueprintIcons";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ResourceSearchBar } from "@/components/hub/ResourceSearchPanel";
import { OFFLINE_REQUIRED_MESSAGE } from "@/lib/use-online-status";
import type { ResourceCategory, Semester } from "@/lib/types";

interface HubHeaderHeroProps {
  semesters: Semester[];
  activeSemesters: Semester[];
  selectedSemesterId: string;
  onSelectSemester: (id: string) => void;
  currentSemester?: Semester;
  onRequestUpload: () => void;
  onOpenOfflineMode?: () => void;
  isOnline?: boolean;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  searchCategory: "Tous" | ResourceCategory;
  onSearchCategoryChange: (c: "Tous" | ResourceCategory) => void;
  searchAllSemesters: boolean;
  onSearchAllSemestersChange: (checked: boolean) => void;
}

export function HubHeader({
  semesters,
  activeSemesters,
  selectedSemesterId,
  onSelectSemester,
  onRequestUpload,
  onOpenOfflineMode,
  isOnline = true,
}: Pick<
  HubHeaderHeroProps,
  | "semesters"
  | "activeSemesters"
  | "selectedSemesterId"
  | "onSelectSemester"
  | "onRequestUpload"
  | "onOpenOfflineMode"
  | "isOnline"
>) {
  return (
    <header className="sticky top-0 z-30 border-b border-grid-line bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <BrandLogo className="h-9 w-9 sm:h-10 sm:w-10" />
          <div className="flex flex-col">
            <span className="font-pixel text-lg font-bold uppercase tracking-wide text-blueprint sm:text-2xl">
              INFORMATIQUE APPLIQUÉE
            </span>
            <span className="font-mono text-[11px] font-medium tracking-wide text-slate-body">
              Faculté des Sciences de Meknès • UMI
            </span>
          </div>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-2 sm:gap-3">
          <nav
            aria-label="Sélecteur de semestre"
            className="flex max-w-full items-center overflow-x-auto rounded-[3px] border border-grid-line bg-surface p-0.5"
          >
            {(activeSemesters.length > 0 ? activeSemesters : semesters).map((sem) => {
              const active = sem.id === selectedSemesterId;
              return (
                <button
                  key={sem.id}
                  type="button"
                  onClick={() => onSelectSemester(sem.id)}
                  className={`min-h-[36px] shrink-0 rounded-[2px] px-3 py-1.5 font-mono text-xs font-bold transition-all ${
                    active
                      ? "bg-blueprint text-white shadow-blueprint-sm"
                      : "text-slate-body hover:text-blueprint"
                  }`}
                >
                  {sem.code}
                </button>
              );
            })}
          </nav>

          {onOpenOfflineMode && (
            <button
              type="button"
              onClick={onOpenOfflineMode}
              data-tour="offline-mode-button"
              title="Mode hors-ligne : télécharger les cours sur cet appareil"
              aria-label="Mode hors-ligne"
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-[3px] border px-2.5 py-2 font-mono text-xs font-semibold transition-colors ${
                isOnline
                  ? "border-grid-line bg-surface text-slate-body hover:border-blueprint hover:text-blueprint"
                  : "border-amber-500/60 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
              }`}
            >
              {isOnline ? (
                <HardDriveDownload className="h-4 w-4" />
              ) : (
                <WifiOff className="h-4 w-4" />
              )}
              <span className="hidden md:inline">Mode hors-ligne</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRequestUpload}
            disabled={!isOnline}
            title={isOnline ? "Partager un document" : OFFLINE_REQUIRED_MESSAGE}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-[3px] border border-blueprint bg-blueprint px-3.5 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-white shadow-blueprint transition-all hover:-translate-y-0.5 hover:bg-blueprint-hover disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
          >
            <UploadCloud className="h-4 w-4" />
            <span>Partager</span>
          </button>

          <ThemeToggle />

          {isOnline ? (
            <Link
              href="/admin"
              title="Espace Administration & Délégué"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-[3px] border border-grid-line bg-surface p-2 text-slate-meta transition-colors hover:border-blueprint hover:text-blueprint"
            >
              <Shield className="h-4 w-4" />
            </Link>
          ) : (
            <span
              role="link"
              aria-disabled="true"
              title={`Espace Administration — ${OFFLINE_REQUIRED_MESSAGE}`}
              className="inline-flex min-h-[40px] min-w-[40px] cursor-not-allowed items-center justify-center rounded-[3px] border border-grid-line bg-surface p-2 text-slate-meta opacity-50"
            >
              <Shield className="h-4 w-4" />
            </span>
          )}
        </div>
      </div>
    </header>
  );
}

export function HubHero({
  currentSemester,
  searchQuery,
  onSearchQueryChange,
  searchCategory,
  onSearchCategoryChange,
  searchAllSemesters,
  onSearchAllSemestersChange,
}: Pick<
  HubHeaderHeroProps,
  | "currentSemester"
  | "searchQuery"
  | "onSearchQueryChange"
  | "searchCategory"
  | "onSearchCategoryChange"
  | "searchAllSemesters"
  | "onSearchAllSemestersChange"
>) {
  return (
    <section className="mb-10 grid items-center gap-8 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <div className="mb-3 inline-flex items-center gap-2 rounded-[2px] border border-blueprint/30 bg-blueprint-tint px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-widest text-blueprint">
          <Layers className="h-3.5 w-3.5" />
          <span>
            Manuel de Référence Communautaire •{" "}
            {currentSemester?.label ?? "Filière IA"}
          </span>
        </div>

        <p className="editorial-dropcap font-serif text-[17px] leading-relaxed text-ink sm:text-[19px]">
          Bienvenue sur l&apos;archive ouverte des étudiants en{" "}
          <strong className="font-semibold text-blueprint">
            Informatique Appliquée
          </strong>{" "}
          à la FS Meknès. Retrouvez et partagez librement tous les supports de{" "}
          <span className="font-mono text-[14px]">Cours</span>, séries de{" "}
          <span className="font-mono text-[14px]">TD</span>,{" "}
          <span className="font-mono text-[14px]">Exercices</span> et sujets d&apos;
          <span className="font-mono text-[14px]">Examens</span> organisés par
          semestre et par module.
        </p>

        <ResourceSearchBar
          searchQuery={searchQuery}
          onSearchQueryChange={onSearchQueryChange}
          searchCategory={searchCategory}
          onSearchCategoryChange={onSearchCategoryChange}
          searchAllSemesters={searchAllSemesters}
          onSearchAllSemestersChange={onSearchAllSemestersChange}
        />
      </div>

      <div className="relative hidden rounded-[4px] border border-grid-line bg-surface/80 p-5 blueprint-dots lg:col-span-5 lg:block">
        <span className="vertical-tag absolute left-2 top-3 font-mono text-[10px] tracking-widest text-slate-meta">
          FIG_001
        </span>
        <span className="vertical-tag absolute right-2 top-3 font-mono text-[10px] tracking-widest text-slate-meta">
          [ {currentSemester?.code ?? "IA"} • FS MEKNÈS ]
        </span>
        <HeroBlueprintSchematic className="mx-auto h-56 w-full" />
      </div>
    </section>
  );
}
