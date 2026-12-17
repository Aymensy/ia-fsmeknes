"use client";

import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { sendAutoBugReport } from "@/lib/bug-reporter-client";
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  RenderTask,
} from "pdfjs-dist/legacy/build/pdf.mjs";

type PdfJsModule = typeof import("pdfjs-dist/legacy/build/pdf.mjs");

/** Self-hosted worker (copied by scripts/copy-pdfjs-assets.mjs) — no CDN, CSP 'self'. */
const WORKER_SRC = "/pdf.worker.min.mjs";
const ASSET_BASE = "/pdfjs";
/** PDF points → CSS pixels (pdf.js "100%" = real paper size). */
const CSS_UNITS = 96 / 72;
const MIN_SCALE = 0.25 * CSS_UNITS;
const MAX_SCALE = 4 * CSS_UNITS;
const ZOOM_STEP = 1.25;
const PAGE_GAP = 12;
const SIDE_PADDING = 12;
/** Stay well under iOS Safari's ~16.7M pixel canvas limit. */
const MAX_CANVAS_PIXELS = 12_000_000;

let pdfJsPromise: Promise<PdfJsModule> | null = null;

/** Client-only, lazy import of PDF.js (never evaluated during SSR). */
export function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfJsPromise) {
    pdfJsPromise = import("pdfjs-dist/legacy/build/pdf.mjs")
      .then((mod) => {
        mod.GlobalWorkerOptions.workerSrc = WORKER_SRC;
        return mod;
      })
      .catch((err) => {
        pdfJsPromise = null;
        throw err;
      });
  }
  return pdfJsPromise;
}

interface PageSize {
  width: number;
  height: number;
}

interface PdfCanvasViewerProps {
  blob: Blob;
  title: string;
  onError: (err: unknown) => void;
}

function isCancelError(err: unknown): boolean {
  return (
    Boolean(err) &&
    typeof err === "object" &&
    (err as { name?: string }).name === "RenderingCancelledException"
  );
}

export function PdfCanvasViewer({ blob, title, onError }: PdfCanvasViewerProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<PageSize[]>([]);
  const [containerWidth, setContainerWidth] = useState(0);
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [currentPage, setCurrentPage] = useState(1);

  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const setScrollNode = useCallback((node: HTMLDivElement | null) => {
    scrollRef.current = node;
    setScrollEl(node);
  }, []);

  // ---- Load document (bytes → getDocument), destroy on close / switch ----
  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask | null = null;
    setDoc(null);
    setSizes([]);
    setCurrentPage(1);
    setZoom("fit");

    void (async () => {
      try {
        const pdfjs = await loadPdfJs();
        const data = new Uint8Array(await blob.arrayBuffer());
        if (cancelled) return;
        task = pdfjs.getDocument({
          data,
          // Pure-JS decoders: no WebAssembly compilation → no 'wasm-unsafe-eval' in CSP
          useWasm: false,
          wasmUrl: `${ASSET_BASE}/wasm/`,
          cMapUrl: `${ASSET_BASE}/cmaps/`,
          standardFontDataUrl: `${ASSET_BASE}/standard_fonts/`,
          enableXfa: false,
        });
        const pdf = await task.promise;
        // (if cancelled, the cleanup's task.destroy() tears the document down)
        if (cancelled) return;
        const first = await pdf.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        const base: PageSize = { width: vp.width, height: vp.height };
        const initial = Array.from({ length: pdf.numPages }, () => base);
        if (cancelled) return;
        setSizes(initial);
        setDoc(pdf);

        // Exact per-page sizes in the background (mixed formats / rotations)
        const exact = initial.slice();
        let changed = false;
        for (let i = 2; i <= pdf.numPages; i++) {
          if (cancelled) return;
          const page = await pdf.getPage(i);
          const v = page.getViewport({ scale: 1 });
          if (v.width !== base.width || v.height !== base.height) {
            exact[i - 1] = { width: v.width, height: v.height };
            changed = true;
          }
        }
        if (!cancelled && changed) setSizes(exact);
      } catch (err) {
        if (!cancelled) onErrorRef.current(err);
      }
    })();

    return () => {
      cancelled = true;
      // Destroys the worker-side document as well → no memory leaks
      if (task) void task.destroy();
    };
  }, [blob]);

  // ---- Container width (fit-to-width) ----
  useEffect(() => {
    if (!scrollEl) return;
    const update = () => setContainerWidth(scrollEl.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(scrollEl);
    return () => ro.disconnect();
  }, [scrollEl]);

  const fitScale = useMemo(() => {
    const widest = sizes.reduce((m, s) => Math.max(m, s.width), 0);
    if (!widest || !containerWidth) return CSS_UNITS;
    const available = Math.max(containerWidth - SIDE_PADDING * 2, 120);
    return Math.min(Math.max(available / widest, MIN_SCALE), MAX_SCALE);
  }, [sizes, containerWidth]);

  const scale = zoom === "fit" ? fitScale : zoom;
  const zoomPct = Math.round((scale / CSS_UNITS) * 100);

  // Keep the reading position when zooming
  const scrollRatioRef = useRef<number | null>(null);
  const applyZoom = (next: number | "fit") => {
    const el = scrollRef.current;
    scrollRatioRef.current =
      el && el.scrollHeight > 0 ? el.scrollTop / el.scrollHeight : null;
    setZoom(next);
  };
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && scrollRatioRef.current !== null) {
      el.scrollTop = scrollRatioRef.current * el.scrollHeight;
      scrollRatioRef.current = null;
    }
  }, [scale]);

  // ---- Current page indicator ----
  useEffect(() => {
    if (!scrollEl || !doc) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const marker = scrollEl.scrollTop + scrollEl.clientHeight * 0.35;
        const pages = scrollEl.querySelectorAll<HTMLElement>("[data-page]");
        let page = 1;
        for (const el of pages) {
          if (el.offsetTop <= marker) page = Number(el.dataset.page);
          else break;
        }
        setCurrentPage(page);
      });
    };
    onScroll();
    scrollEl.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      scrollEl.removeEventListener("scroll", onScroll);
    };
  }, [scrollEl, doc, scale]);

  const zoomOut = () =>
    applyZoom(Math.max(MIN_SCALE, Math.round((scale / ZOOM_STEP) * 1000) / 1000));
  const zoomIn = () =>
    applyZoom(Math.min(MAX_SCALE, Math.round(scale * ZOOM_STEP * 1000) / 1000));

  const numPages = doc?.numPages ?? 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Compact toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-grid-line bg-surface/95 px-3 py-1.5 font-mono text-[11px] text-slate-body">
        <span className="tabular-nums" aria-live="polite">
          {numPages > 0 ? (
            <>
              Page <strong className="text-ink">{currentPage}</strong> / {numPages}
            </>
          ) : (
            "Chargement…"
          )}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={zoomOut}
            disabled={!doc || scale <= MIN_SCALE}
            aria-label="Zoom arrière"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[3px] border border-grid-line bg-paper text-ink transition-colors hover:border-blueprint hover:text-blueprint disabled:opacity-40"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => applyZoom("fit")}
            disabled={!doc}
            title="Ajuster à la largeur"
            aria-label={`Zoom ${zoomPct} % — ajuster à la largeur`}
            className={`h-8 min-w-[56px] rounded-[3px] border px-2 font-semibold tabular-nums transition-colors disabled:opacity-40 ${
              zoom === "fit"
                ? "border-blueprint/50 bg-blueprint-tint text-blueprint"
                : "border-grid-line bg-paper text-ink hover:border-blueprint hover:text-blueprint"
            }`}
          >
            {zoomPct}%
          </button>
          <button
            type="button"
            onClick={zoomIn}
            disabled={!doc || scale >= MAX_SCALE}
            aria-label="Zoom avant"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[3px] border border-grid-line bg-paper text-ink transition-colors hover:border-blueprint hover:text-blueprint disabled:opacity-40"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable page stack */}
      <div
        ref={setScrollNode}
        className={`relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[var(--pdf-viewport-bg)] ${
          zoom === "fit" ? "overflow-x-hidden" : "overflow-x-auto"
        }`}
        style={{ WebkitOverflowScrolling: "touch" }}
        aria-label={`Pages du PDF ${title}`}
      >
        {!doc ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 font-mono text-xs text-slate-body">
            <Loader2 className="h-6 w-6 animate-spin text-blueprint" />
            <span>Préparation du document…</span>
          </div>
        ) : (
          <div
            className="mx-auto flex w-max min-w-full flex-col items-center"
            style={{ padding: `${PAGE_GAP}px ${SIDE_PADDING}px`, gap: PAGE_GAP }}
          >
            {sizes.map((size, i) => (
              <PdfPage
                key={i}
                doc={doc}
                pageNumber={i + 1}
                width={Math.floor(size.width * scale)}
                height={Math.floor(size.height * scale)}
                scale={scale}
                root={scrollEl}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface PdfPageProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  width: number;
  height: number;
  scale: number;
  root: HTMLElement | null;
}

const PdfPage = memo(function PdfPage({
  doc,
  pageNumber,
  width,
  height,
  scale,
  root,
}: PdfPageProps) {
  const holderRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [near, setNear] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [failed, setFailed] = useState(false);

  // Lazy: only pages within ~1–2 screens of the viewport keep a canvas
  useEffect(() => {
    const el = holderRef.current;
    if (!el || !root) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setNear(entry.isIntersecting);
      },
      { root, rootMargin: "150% 0px 150% 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  useEffect(() => {
    if (!near) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let task: RenderTask | null = null;
    setFailed(false);

    void (async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;
        const cssViewport = page.getViewport({ scale });
        let outputScale = Math.min(window.devicePixelRatio || 1, 2);
        const pixels = cssViewport.width * cssViewport.height * outputScale * outputScale;
        if (pixels > MAX_CANVAS_PIXELS) {
          outputScale = Math.sqrt(
            MAX_CANVAS_PIXELS / (cssViewport.width * cssViewport.height)
          );
        }
        const viewport = page.getViewport({ scale: scale * outputScale });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        task = page.render({ canvas, viewport });
        await task.promise;
        if (!cancelled) setRendered(true);
      } catch (err) {
        if (cancelled || isCancelError(err)) return;
        console.error("[PdfPreviewModal]", `page ${pageNumber} render failed`, err);
        const e = err instanceof Error ? err : new Error(String(err));
        sendAutoBugReport({
          category: "render_error",
          message: `[PdfViewer] page ${pageNumber} render failed: ${e.name}: ${e.message}`,
          stack_trace: e.stack ?? null,
          context: { origin: "pdf-viewer", page: pageNumber },
        });
        setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      task?.cancel();
      setRendered(false);
      // Release canvas backing memory right away (iOS Safari keeps it otherwise)
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [near, doc, pageNumber, scale]);

  return (
    <div
      ref={holderRef}
      data-page={pageNumber}
      className="relative shrink-0 overflow-hidden rounded-[2px] bg-white shadow-card ring-1 ring-black/5"
      style={{ width, height }}
    >
      {near && (
        <canvas
          ref={canvasRef}
          aria-label={`Page ${pageNumber}`}
          className="block h-full w-full"
          style={{ width, height }}
        />
      )}
      {(!near || !rendered) && !failed && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="font-mono text-[10px] text-slate-400">
            {near ? <Loader2 className="h-4 w-4 animate-spin text-blueprint/60" /> : pageNumber}
          </span>
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center p-4 text-center font-mono text-[11px] text-slate-500">
          Impossible d&apos;afficher la page {pageNumber}
        </div>
      )}
    </div>
  );
});
