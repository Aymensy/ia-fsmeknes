"use client";

import { useEffect } from "react";
import { sendAutoBugReport } from "@/lib/bug-reporter-client";
import { isChunkLoadError, recoverFromStaleDeployment } from "@/lib/stale-deploy";

function formatRejectionReason(reason: unknown): {
  message: string;
  stack: string | null;
} {
  if (reason instanceof Error) {
    return {
      message: reason.message || reason.name || "Promesse rejetée sans message",
      stack: reason.stack ?? null,
    };
  }
  if (typeof reason === "string") {
    return {
      message: reason,
      stack: null,
    };
  }
  try {
    return {
      message: JSON.stringify(reason) ?? "Rejet asynchrone inconnu",
      stack: null,
    };
  } catch {
    return {
      message: String(reason ?? "Rejet asynchrone inconnu"),
      stack: null,
    };
  }
}

export function BugTracker() {
  useEffect(() => {
    const handleWindowError = (event: ErrorEvent) => {
      const err = event.error as Error | undefined;
      const message =
        (err && typeof err.message === "string" && err.message) ||
        event.message ||
        "Erreur d'exécution inconnue";

      // Stale deployment: refresh once instead of reporting a bug
      if (isChunkLoadError(err ?? message) && recoverFromStaleDeployment()) return;

      const fallbackLocation = event.filename
        ? `${event.filename}:${event.lineno || 0}:${event.colno || 0}`
        : null;

      const stack =
        (err && typeof err.stack === "string" && err.stack) || fallbackLocation;

      sendAutoBugReport({
        category: "runtime_error",
        message,
        stack_trace: stack,
        context: fallbackLocation ? { source_file: fallbackLocation } : null,
      });
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isChunkLoadError(event.reason) && recoverFromStaleDeployment()) return;
      const { message, stack } = formatRejectionReason(event.reason);
      sendAutoBugReport({
        category: "runtime_error",
        message,
        stack_trace: stack,
        context: { origin: "unhandledrejection" },
      });
    };

    window.addEventListener("error", handleWindowError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);

    return () => {
      window.removeEventListener("error", handleWindowError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, []);

  return null;
}
