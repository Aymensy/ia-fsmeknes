"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { AppUpdatingNotice } from "@/components/AppUpdatingNotice";
import { sendAutoBugReport } from "@/lib/bug-reporter-client";
import { useStaleChunkRecovery } from "@/lib/use-stale-chunk-recovery";

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  // Stale deployment (ChunkLoadError): clear shell caches + reload once
  const mode = useStaleChunkRecovery(error, () => {
    sendAutoBugReport({
      category: "render_error",
      message: error.message || "Erreur de rendu de la page",
      stack_trace: error.stack ?? null,
      context: error.digest ? { digest: error.digest } : null,
    });
  });

  if (mode === "recovering") {
    return (
      <main className="flex flex-1 items-center justify-center bg-paper px-4 py-12 text-ink">
        <AppUpdatingNotice />
      </main>
    );
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-paper px-4 py-12 text-ink">
      <section className="w-full max-w-lg rounded-[4px] border border-grid-line bg-surface p-6 shadow-blueprint sm:p-8">
        <div className="mb-4 inline-flex items-center gap-2 rounded-[2px] border border-red-300 bg-red-50 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>Incident technique détecté</span>
        </div>

        <h1 className="font-pixel text-2xl font-bold uppercase text-ink">
          Une erreur s&apos;est produite
        </h1>
        <p className="mt-2 font-serif text-base text-slate-body">
          Cette page a rencontré un problème inattendu. L&apos;incident a été
          transmis automatiquement à l&apos;équipe technique pour correction.
        </p>

        {error.digest && (
          <p className="mt-3 rounded-[3px] border border-grid-line bg-paper px-3 py-1.5 font-mono text-[11px] text-slate-meta">
            Référence : <span className="text-ink">{error.digest}</span>
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-2 rounded-[3px] border border-blueprint bg-blueprint px-4 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-white shadow-blueprint-sm transition-colors hover:bg-blueprint-hover"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Réessayer
          </button>

          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-[3px] border border-grid-line bg-paper px-4 py-2 font-mono text-xs font-semibold text-ink transition-colors hover:border-blueprint hover:text-blueprint"
          >
            <Home className="h-3.5 w-3.5" />
            Retour à l&apos;accueil
          </Link>
        </div>
      </section>
    </main>
  );
}
