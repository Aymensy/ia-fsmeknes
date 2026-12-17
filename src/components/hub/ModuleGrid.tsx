"use client";

import React from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Plus } from "lucide-react";
import { ModuleSchematic } from "@/components/BlueprintIcons";
import { ModuleOfflineButton } from "@/components/offline/ModuleOfflineButton";
import { OFFLINE_REQUIRED_MESSAGE, useOnlineStatus } from "@/lib/use-online-status";
import { useRevisionChecklist } from "@/lib/revision-checklist";
import type { Module, PublicResource, Semester } from "@/lib/types";

interface ModuleGridProps {
  currentSemester?: Semester;
  modules: Module[];
  resources: PublicResource[];
  onOpenModule: (moduleId: string) => void;
  onRequestUpload: () => void;
}

export function ModuleGrid({
  currentSemester,
  modules,
  resources,
  onOpenModule,
  onRequestUpload,
}: ModuleGridProps) {
  const { reviewedIds } = useRevisionChecklist();
  const isOnline = useOnlineStatus();

  return (
    <section aria-label="Modules du semestre">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-blueprint">
            [ PROGRAMME {currentSemester?.code ?? ""} ]
          </span>
          <h1 className="mt-0.5 font-pixel text-xl font-bold uppercase text-ink sm:text-2xl">
            Modules — {currentSemester?.label ?? "Informatique Appliquée"}
          </h1>
        </div>

        <button
          type="button"
          onClick={onRequestUpload}
          disabled={!isOnline}
          title={isOnline ? undefined : OFFLINE_REQUIRED_MESSAGE}
          className="inline-flex items-center gap-1.5 rounded-[3px] border border-grid-line bg-surface px-3.5 py-2 font-mono text-xs font-semibold text-blueprint transition-all hover:border-blueprint hover:shadow-blueprint-sm disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
        >
          <Plus className="h-3.5 w-3.5" />
          Ajouter un document
        </button>
      </div>

      {modules.length === 0 ? (
        <div className="blueprint-grid rounded-[4px] border border-dashed border-grid-line bg-surface p-10 text-center">
          <p className="font-mono text-sm font-semibold text-ink">
            Aucun module configuré pour {currentSemester?.code ?? "ce semestre"} pour l&apos;instant.
          </p>
          <p className="mt-1 font-serif text-sm text-slate-body">
            Les modules seront publiés par l&apos;administration dès l&apos;ouverture du semestre.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((mod, idx) => {
            const modResources = resources.filter((r) => r.module_id === mod.id);
            const coursCount = modResources.filter((r) => r.category === "Cours").length;
            const tdCount = modResources.filter((r) => r.category === "TD").length;
            const exercicesCount = modResources.filter((r) => r.category === "Exercices").length;
            const examCount = modResources.filter((r) => r.category === "Examens").length;
            const reviewedCount = modResources.filter((r) =>
              reviewedIds.has(r.id)
            ).length;
            const reviewedPct =
              modResources.length > 0
                ? Math.round((reviewedCount / modResources.length) * 100)
                : 0;

            return (
              <motion.div
                key={mod.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.04 }}
                onClick={() => onOpenModule(mod.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenModule(mod.id);
                  }
                }}
                className="group relative flex cursor-pointer flex-col justify-between rounded-[4px] border border-grid-line bg-surface p-5 transition-all hover:-translate-y-0.5 hover:border-blueprint hover:shadow-blueprint"
              >
                <span className="vertical-tag absolute right-2.5 top-3 font-mono text-[9px] tracking-widest text-slate-meta group-hover:text-blueprint">
                  MOD_{String(idx + 1).padStart(2, "0")}
                </span>

                <div>
                  <div className="mb-3 flex items-start justify-between pr-4">
                    <div className="rounded-[3px] border border-grid-line bg-paper p-2 blueprint-dots">
                      <ModuleSchematic code={mod.code} name={mod.name} />
                    </div>
                    <span className="rounded-[2px] border border-blueprint/30 bg-blueprint-tint px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-blueprint">
                      {mod.code}
                    </span>
                  </div>

                  <h2 className="pr-4 font-mono text-[15px] font-bold leading-snug text-ink group-hover:text-blueprint">
                    {mod.name}
                  </h2>
                </div>

                <div className="mt-5 border-t border-grid-line pt-3">
                  <div className="grid grid-cols-4 gap-1 font-mono text-[10px] sm:text-[11px]">
                    <span className="rounded-[2px] bg-paper px-1.5 py-1 text-center text-slate-body">
                      Cours <strong className="text-blueprint">{coursCount}</strong>
                    </span>
                    <span className="rounded-[2px] bg-paper px-1.5 py-1 text-center text-slate-body">
                      TD <strong className="text-blueprint">{tdCount}</strong>
                    </span>
                    <span
                      title="Exercices"
                      className="rounded-[2px] bg-paper px-1.5 py-1 text-center text-slate-body"
                    >
                      Exo <strong className="text-blueprint">{exercicesCount}</strong>
                    </span>
                    <span
                      title="Examens"
                      className="rounded-[2px] bg-paper px-1.5 py-1 text-center text-slate-body"
                    >
                      Exam <strong className="text-blueprint">{examCount}</strong>
                    </span>
                  </div>
                  {modResources.length > 0 && (
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-slate-meta">
                        {modResources.length} PDF
                      </span>
                      <ModuleOfflineButton
                        moduleItem={mod}
                        semesterCode={currentSemester?.code ?? ""}
                        resources={modResources}
                      />
                    </div>
                  )}
                  {reviewedCount > 0 && (
                    <div className="mt-2.5">
                      <div className="mb-1 flex items-center justify-between font-mono text-[10px]">
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" />
                          Révisé {reviewedCount}/{modResources.length}
                        </span>
                        <span className="tabular-nums text-slate-meta">
                          {reviewedPct}%
                        </span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-paper">
                        <div
                          className="h-full bg-emerald-500 transition-all duration-300"
                          style={{ width: `${reviewedPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </section>
  );
}
