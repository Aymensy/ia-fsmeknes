import React from "react";
import { ReportBugButton } from "@/components/ReportBugModal";

export function Footer() {
  return (
    <footer className="border-t border-grid-line bg-surface/90">
      <div className="h-[2px] w-full bg-gradient-to-r from-blueprint/15 via-blueprint/60 to-blueprint/15" />
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-5 text-center font-mono text-[11px] text-slate-meta sm:flex-row sm:px-6 sm:text-left lg:px-8">
        <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2">
          <span className="font-semibold text-ink">
            Informatique Appliquée • Faculté des Sciences de Meknès (UMI)
          </span>
          <span className="hidden text-grid-line sm:inline">|</span>
          <span>Initiative étudiante bénévole • PDF uniquement</span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 sm:justify-end">
          <ReportBugButton />
          <p className="font-mono text-[11px] text-slate-body">
            Conçu et développé par{" "}
            <span className="font-semibold text-blueprint">Ayman</span> • Tous
            droits réservés
          </p>
        </div>
      </div>
    </footer>
  );
}
