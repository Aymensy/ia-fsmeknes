import React from "react";
import { Loader2 } from "lucide-react";

/** Neutral screen shown while a stale deployment is being refreshed. */
export function AppUpdatingNotice() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center gap-3 text-center font-mono text-xs text-slate-body"
    >
      <Loader2 className="h-6 w-6 animate-spin text-blueprint" />
      <p className="text-sm font-semibold text-ink">Mise à jour de l&apos;application…</p>
      <p>Une nouvelle version est disponible, rechargement en cours.</p>
    </div>
  );
}
