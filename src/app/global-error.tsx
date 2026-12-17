"use client";

import React from "react";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { AppUpdatingNotice } from "@/components/AppUpdatingNotice";
import { sendAutoBugReport } from "@/lib/bug-reporter-client";
import { useStaleChunkRecovery } from "@/lib/use-stale-chunk-recovery";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  // Stale deployment (ChunkLoadError): clear shell caches + reload once
  const mode = useStaleChunkRecovery(error, () => {
    sendAutoBugReport({
      category: "render_error",
      message: error.message || "Erreur critique de l'application",
      stack_trace: error.stack ?? null,
      context: {
        boundary: "global-error",
        ...(error.digest ? { digest: error.digest } : {}),
      },
    });
  });

  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <title>Erreur critique • IA FS Meknès</title>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        suppressHydrationWarning
        className="flex min-h-screen flex-col items-center justify-center bg-paper px-4 py-12 text-ink antialiased"
      >
        {mode === "recovering" ? (
          <AppUpdatingNotice />
        ) : (
        <main className="w-full max-w-lg rounded-[4px] border border-grid-line bg-surface p-6 shadow-blueprint sm:p-8">
          <div className="mb-4 inline-flex items-center gap-2 rounded-[2px] border border-red-300 bg-red-50 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Erreur critique de l&apos;interface</span>
          </div>

          <h1 className="font-pixel text-2xl font-bold uppercase text-ink">
            Oups, quelque chose a bloqué
          </h1>
          <p className="mt-2 font-serif text-base text-slate-body">
            L&apos;application a rencontré un problème inattendu. Ce souci vient
            d&apos;être signalé automatiquement pour nous aider à le corriger.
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

            <button
              type="button"
              onClick={() => {
                window.location.href = "/";
              }}
              className="inline-flex items-center gap-2 rounded-[3px] border border-grid-line bg-paper px-4 py-2 font-mono text-xs font-semibold text-ink transition-colors hover:border-blueprint hover:text-blueprint"
            >
              <Home className="h-3.5 w-3.5" />
              Retour à l&apos;accueil
            </button>
          </div>
        </main>
        )}
      </body>
    </html>
  );
}
