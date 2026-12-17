"use client";

import { useEffect, useState } from "react";
import { isChunkLoadError, recoverFromStaleDeployment } from "@/lib/stale-deploy";

export type BoundaryMode = "recovering" | "error";

/**
 * For error boundaries: a ChunkLoadError (stale deployment) triggers a single
 * guarded cache-clear + reload instead of the error screen. `onRealError` runs
 * only when the error is shown to the user (e.g. to report it).
 */
export function useStaleChunkRecovery(
  error: unknown,
  onRealError: () => void
): BoundaryMode {
  // Deterministic first render (same on server and client)
  const [mode, setMode] = useState<BoundaryMode>(() =>
    isChunkLoadError(error) ? "recovering" : "error"
  );

  useEffect(() => {
    if (isChunkLoadError(error) && recoverFromStaleDeployment()) {
      setMode("recovering");
      return;
    }
    setMode("error");
    onRealError();
    // onRealError is intentionally read once per error
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  return mode;
}
