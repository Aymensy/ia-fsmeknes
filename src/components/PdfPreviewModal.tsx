"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CloudOff,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  WifiOff,
  X,
} from "lucide-react";
import { fetchAndCachePdf, getOfflinePdfBlob } from "@/lib/offline-pdfs";
import { sendAutoBugReport } from "@/lib/bug-reporter-client";
import { isChunkLoadError, recoverFromStaleDeployment } from "@/lib/stale-deploy";
import { OFFLINE_REQUIRED_MESSAGE, useOnlineStatus } from "@/lib/use-online-status";
import type { PublicResource } from "@/lib/types";

// PDF.js canvas viewer, loaded client-side on demand. Not next/dynamic: a
// failed chunk (stale deployment → 404) must never bubble up to the route
// error boundary and blank the whole page.
type PdfViewerComponent = typeof import("@/components/pdf/PdfCanvasViewer").PdfCanvasViewer;
let viewerPromise: Promise<PdfViewerComponent> | null = null;

function loadPdfViewer(): Promise<PdfViewerComponent> {
  if (!viewerPromise) {
    viewerPromise = import("@/components/pdf/PdfCanvasViewer").then((m) => {
      void m.loadPdfJs().catch(() => undefined); // warm PDF.js in parallel
      return m.PdfCanvasViewer;
    });
    viewerPromise.catch(() => {
      viewerPromise = null; // allow a retry later
    });
  }
  return viewerPromise;
}

interface PdfPreviewModalProps {
  resource: PublicResource | null;
  moduleName?: string;
  semesterCode?: string;
  onClose: () => void;
}

type PreviewState =
  | { kind: "loading" }
  | { kind: "ready"; blob: Blob; url: string; cached: boolean }
  /** Bytes unavailable (fetch blocked, e.g. IDM) or PDF.js could not render. */
  | { kind: "fallback"; reason: "blocked" | "render"; blob?: Blob; url?: string }
  | { kind: "unavailable" };

const LOG_TAG = "[PdfPreviewModal]";

function isOffline(): boolean {
  return typeof navigator !== "undefined" && !navigator.onLine;
}

/** Plain CORS fetch without caching (e.g. auto-cache limit reached). */
async function fetchPdfBlob(
  url: string,
  signal: AbortSignal
): Promise<{ blob: Blob } | { error: unknown }> {
  try {
    const res = await fetch(url, { mode: "cors", credentials: "omit", signal });
    if (!res.ok) {
      return { error: `HTTP ${res.status} ${res.statusText} (type: ${res.type})` };
    }
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength === 0) return { error: "Empty response body (0 bytes)" };
    return { blob: new Blob([buffer], { type: "application/pdf" }) };
  } catch (err) {
    return { error: err };
  }
}

function reportViewerError(err: unknown, where: string, resource: PublicResource | null) {
  const e = err instanceof Error ? err : new Error(String(err));
  sendAutoBugReport({
    category: "render_error",
    message: `[PdfViewer] ${where}: ${e.name}: ${e.message || "erreur inconnue"}`,
    stack_trace: e.stack ?? null,
    context: {
      origin: "pdf-viewer",
      ...(resource ? { resource_id: resource.id, resource_title: resource.title } : {}),
    },
  });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 o";
  if (bytes < 1024) return `${bytes} o`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} Ko`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb < 10 ? 2 : 1)} Mo`;
  return `${(mb / 1024).toFixed(2)} Go`;
}

export function safePdfFileName(title: string): string {
  return `${title.replace(/[^a-zA-Z0-9À-ÿ _-]/g, "_")}.pdf`;
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke later: Safari may still be reading the blob right after click()
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
}

/**
 * Warm the SW cache with the viewer chunk + PDF.js library while online, so
 * the very first offline preview works even if no PDF was opened online yet.
 */
function prefetchPdfViewer(): void {
  if (isOffline()) return;
  loadPdfViewer().catch(() => undefined);
}

export function PdfPreviewModal({
  resource,
  moduleName,
  semesterCode,
  onClose,
}: PdfPreviewModalProps) {
  const isOnline = useOnlineStatus();
  const [preview, setPreview] = useState<PreviewState>({ kind: "loading" });
  const [downloading, setDownloading] = useState(false);
  const [Viewer, setViewer] = useState<PdfViewerComponent | null>(null);
  const [updating, setUpdating] = useState(false);

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Keep latest context without re-triggering the load effect
  const contextRef = useRef({ moduleName: moduleName ?? "", semesterCode: semesterCode ?? "" });
  useEffect(() => {
    contextRef.current = { moduleName: moduleName ?? "", semesterCode: semesterCode ?? "" };
  }, [moduleName, semesterCode]);

  // Background prefetch of the viewer code once the page is idle
  useEffect(() => {
    const t = window.setTimeout(prefetchPdfViewer, 5000);
    return () => window.clearTimeout(t);
  }, []);

  const resourceId = resource?.id ?? null;
  const resourceRef = useRef(resource);
  resourceRef.current = resource;

  useEffect(() => {
    const current = resourceRef.current;
    if (!resourceId || !current) return;

    let cancelled = false;
    let objectUrl: string | null = null;
    const controller = new AbortController();
    setPreview({ kind: "loading" });

    const showReady = (blob: Blob, cached: boolean) => {
      const typed =
        blob.type === "application/pdf"
          ? blob
          : new Blob([blob], { type: "application/pdf" });
      objectUrl = URL.createObjectURL(typed);
      setPreview({ kind: "ready", blob: typed, url: objectUrl, cached });
    };

    const showBlocked = (reason: string, err: unknown) => {
      if (cancelled) return;
      console.error(LOG_TAG, reason, { url: current.file_url, error: err });
      setPreview(isOffline() ? { kind: "unavailable" } : { kind: "fallback", reason: "blocked" });
    };

    void (async () => {
      try {
        // 1) Saved offline → bytes straight from ia-pdfs-v1 (zero network)
        const cachedBlob = await getOfflinePdfBlob(current.file_url);
        if (cancelled) return;
        if (cachedBlob) {
          showReady(cachedBlob, true);
          return;
        }

        // 2) Offline and not saved
        if (isOffline()) {
          setPreview({ kind: "unavailable" });
          return;
        }

        // 3) Online: CORS fetch + auto-save into ia-pdfs-v1
        const res = await fetchAndCachePdf(current, contextRef.current, {
          signal: controller.signal,
          enforceSoftCap: true,
        });
        if (cancelled) return;
        if (res.ok) {
          showReady(res.blob, true);
          return;
        }
        console.error(LOG_TAG, "fetch + cache failed:", res.error, {
          url: current.file_url,
          cause: res.cause,
        });
        if (isOffline()) {
          setPreview({ kind: "unavailable" });
          return;
        }

        // 4) Not cacheable: fetch bytes without caching
        const plain = await fetchPdfBlob(current.file_url, controller.signal);
        if (cancelled) return;
        if ("blob" in plain) {
          showReady(plain.blob, false);
          return;
        }
        // 5) fetch() blocked/intercepted (e.g. IDM) → clean fallback card
        showBlocked("PDF bytes could not be fetched:", plain.error);
      } catch (err) {
        showBlocked("unexpected error while loading the PDF:", err);
      }
    })();

    // Revoked only when the modal closes or the resource changes
    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [resourceId]);

  useEffect(() => {
    if (!resourceId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [resourceId]);

  /** Viewer / PDF.js code failed to load: stale deployment → refresh once. */
  const handleCodeLoadError = useCallback((err: unknown): boolean => {
    if (!isChunkLoadError(err)) return false;
    console.error(LOG_TAG, "viewer code is from a previous deployment:", err);
    if (recoverFromStaleDeployment()) {
      setUpdating(true);
      return true;
    }
    return false;
  }, []);

  const needsViewer = preview.kind === "ready" && !Viewer;
  useEffect(() => {
    if (!needsViewer) return;
    let cancelled = false;
    loadPdfViewer()
      .then((component) => {
        if (!cancelled) setViewer(() => component);
      })
      .catch((err: unknown) => {
        if (cancelled || handleCodeLoadError(err)) return;
        console.error(LOG_TAG, "PDF viewer could not be loaded:", err);
        reportViewerError(err, "viewer load failed", resourceRef.current);
        setPreview((prev) =>
          prev.kind === "ready"
            ? { kind: "fallback", reason: "render", blob: prev.blob, url: prev.url }
            : prev
        );
      });
    return () => {
      cancelled = true;
    };
  }, [needsViewer, handleCodeLoadError]);

  const handleRenderError = useCallback((err: unknown) => {
    if (handleCodeLoadError(err)) return;
    console.error(LOG_TAG, "PDF.js could not open this document:", err);
    reportViewerError(err, "PDF.js init/render failed", resourceRef.current);
    setPreview((prev) =>
      prev.kind === "ready"
        ? { kind: "fallback", reason: "render", blob: prev.blob, url: prev.url }
        : prev
    );
  }, [handleCodeLoadError]);

  const localBlob =
    preview.kind === "ready" || preview.kind === "fallback" ? preview.blob : undefined;
  const localUrl =
    preview.kind === "ready" || preview.kind === "fallback" ? preview.url : undefined;

  async function handleDownload(item: PublicResource) {
    if (downloading) return;
    // Reuse the bytes already loaded: zero network access
    if (localBlob) {
      triggerBlobDownload(localBlob, safePdfFileName(item.title));
      return;
    }
    setDownloading(true);
    try {
      const res = await fetchAndCachePdf(item, contextRef.current);
      if (res.ok) {
        triggerBlobDownload(res.blob, safePdfFileName(item.title));
        return;
      }
      console.error(LOG_TAG, "download failed:", res.error, { cause: res.cause });
      if (navigator.onLine) {
        window.open(item.file_url, "_blank", "noopener,noreferrer");
      }
    } finally {
      setDownloading(false);
    }
  }

  const isCachedView = preview.kind === "ready" && preview.cached;
  const canDownload = isOnline || Boolean(localBlob);
  // Online: the original URL opens most reliably in a new tab (mobile/PWA);
  // offline: the local blob: copy.
  const openHref = isOnline ? resource?.file_url : localUrl;

  return (
    <AnimatePresence>
      {resource && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-0 backdrop-blur-md dark:bg-black/70 sm:p-5"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={`Aperçu PDF : ${resource.title}`}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-blueprint flex h-[100dvh] w-full max-w-5xl flex-col overflow-hidden rounded-none sm:h-[90vh] sm:rounded-[4px]"
          >
            {/* Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-grid-line bg-surface/95 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] uppercase tracking-wider text-slate-meta">
                  <span className="rounded-[2px] bg-blueprint-tint px-1.5 py-0.5 font-semibold text-blueprint">
                    {resource.category}
                  </span>
                  {moduleName && <span className="hidden sm:inline">{moduleName}</span>}
                  <span>• {formatBytes(resource.file_size_bytes)}</span>
                  <span className="hidden sm:inline">• Par {resource.uploader_name}</span>
                  {isCachedView && (
                    <span className="inline-flex items-center gap-1 rounded-[2px] bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <WifiOff className="h-3 w-3" />
                      Hors-ligne ✓
                    </span>
                  )}
                </div>
                <h3 className="mt-1 flex items-center gap-2 font-mono text-sm font-bold text-ink sm:text-base">
                  <FileText className="h-4 w-4 shrink-0 text-blueprint" />
                  <span className="truncate">{resource.title}</span>
                </h3>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  disabled={!canDownload || downloading}
                  title={canDownload ? "Télécharger le PDF" : OFFLINE_REQUIRED_MESSAGE}
                  onClick={() => void handleDownload(resource)}
                  className="inline-flex items-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint px-3 py-2 font-mono text-xs font-semibold text-white shadow-blueprint-sm transition-all hover:bg-blueprint-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {downloading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">Télécharger</span>
                </button>
                {openHref ? (
                  <a
                    href={openHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-[3px] border border-grid-line bg-surface px-3 py-2 font-mono text-xs font-medium text-ink transition-colors hover:border-blueprint hover:text-blueprint"
                    title="Ouvrir dans un nouvel onglet"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Ouvrir</span>
                  </a>
                ) : (
                  <span
                    title={OFFLINE_REQUIRED_MESSAGE}
                    aria-disabled="true"
                    className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-[3px] border border-grid-line bg-surface px-3 py-2 font-mono text-xs font-medium text-slate-meta opacity-60"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Ouvrir</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fermer l'aperçu"
                  className="rounded-[3px] border border-grid-line bg-surface p-2 text-slate-body transition-colors hover:border-blueprint hover:text-blueprint"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* PDF Viewport */}
            <div className="relative min-h-0 flex-1 bg-[var(--pdf-viewport-bg)]">
              {(preview.kind === "loading" || (preview.kind === "ready" && !Viewer) || updating) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 font-mono text-xs text-slate-body">
                  <Loader2 className="h-6 w-6 animate-spin text-blueprint" />
                  <span>
                    {updating ? "Mise à jour de l'application…" : "Chargement du PDF…"}
                  </span>
                </div>
              )}

              {preview.kind === "ready" && Viewer && !updating && (
                <Viewer
                  key={preview.url}
                  blob={preview.blob}
                  title={resource.title}
                  onError={handleRenderError}
                />
              )}

              {preview.kind === "unavailable" && (
                <div className="absolute inset-0 flex items-center justify-center p-6">
                  <div className="max-w-sm rounded-[4px] border border-grid-line bg-surface p-5 text-center">
                    <CloudOff className="mx-auto mb-2 h-8 w-8 text-slate-meta" />
                    <p className="font-mono text-sm font-bold text-ink">Non téléchargé</p>
                    <p className="mt-1 font-mono text-[11px] leading-relaxed text-slate-body">
                      Ce PDF n&apos;a pas encore été enregistré sur cet appareil.
                      Reconnectez-vous pour l&apos;ouvrir — il sera ensuite
                      disponible hors-ligne automatiquement.
                    </p>
                  </div>
                </div>
              )}

              {preview.kind === "fallback" && (
                <div className="absolute inset-0 flex items-center justify-center p-6">
                  <div className="w-full max-w-sm rounded-[4px] border border-grid-line bg-surface p-5 text-center">
                    <FileText className="mx-auto mb-2 h-8 w-8 text-blueprint" />
                    <p className="font-mono text-sm font-bold text-ink">
                      Aperçu indisponible ici
                    </p>
                    <p className="mt-1 font-mono text-[11px] leading-relaxed text-slate-body">
                      {preview.reason === "blocked"
                        ? "Le navigateur (ou une extension de téléchargement) a bloqué le chargement du PDF dans l'application."
                        : "Le lecteur intégré n'a pas pu afficher ce PDF sur cet appareil."}{" "}
                      Vous pouvez l&apos;ouvrir ou le télécharger directement.
                    </p>
                    <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
                      {(isOnline || preview.url) && (
                        <a
                          href={isOnline ? resource.file_url : preview.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint px-3.5 py-2 font-mono text-xs font-semibold text-white hover:bg-blueprint-hover"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Ouvrir le PDF
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={!canDownload || downloading}
                        onClick={() => void handleDownload(resource)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-[3px] border border-grid-line bg-paper px-3.5 py-2 font-mono text-xs font-semibold text-ink hover:border-blueprint hover:text-blueprint disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Télécharger
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
