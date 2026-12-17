"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useOnlineStatus } from "@/lib/use-online-status";
import type { PublicResource, ResourceCategory } from "@/lib/types";

/** Persistent PDF cache — shared with public/sw.js and never purged on deploy. */
export const OFFLINE_PDF_CACHE = "ia-pdfs-v1";
const LEGACY_PDF_CACHES = ["ia-fsmeknes-offline-pdfs-v1"];
const OFFLINE_PDF_META_KEY = "ia-fsmeknes-offline-pdfs-meta-v1";
const OFFLINE_PDF_EVENT = "ia-offline-pdfs-change";
/** Soft cap only for silent auto-caching on preview; explicit downloads use the browser quota. */
const AUTO_CACHE_SOFT_CAP_BYTES = 300 * 1024 * 1024;
const DEFAULT_CONCURRENCY = 3;

export interface OfflinePdfEntry {
  id: string;
  module_id: string;
  module_name: string;
  semester_code: string;
  category: ResourceCategory;
  title: string;
  uploader_name: string;
  file_url: string;
  storage_path: string;
  file_size_bytes: number;
  created_at: string;
  saved_at: string;
}

export interface OfflineContext {
  moduleName: string;
  semesterCode: string;
}

export interface OfflineBatchItem {
  resource: PublicResource;
  context: OfflineContext;
}

export function isOfflineCacheSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "caches" in window &&
    typeof window.caches?.open === "function"
  );
}

// ---------------------------------------------------------------------------
// Legacy cache migration (ia-fsmeknes-offline-pdfs-v1 → ia-pdfs-v1)
// ---------------------------------------------------------------------------
let migrationPromise: Promise<void> | null = null;

function ensureMigrated(): Promise<void> {
  if (!isOfflineCacheSupported()) return Promise.resolve();
  if (!migrationPromise) {
    migrationPromise = (async () => {
      try {
        const names = await window.caches.keys();
        for (const legacyName of LEGACY_PDF_CACHES) {
          if (!names.includes(legacyName)) continue;
          const legacy = await window.caches.open(legacyName);
          const target = await window.caches.open(OFFLINE_PDF_CACHE);
          for (const req of await legacy.keys()) {
            if (await target.match(req, { ignoreVary: true })) continue;
            const res = await legacy.match(req, { ignoreVary: true });
            if (res) await target.put(req, res);
          }
          await window.caches.delete(legacyName);
        }
      } catch {
        // Never lose data: legacy cache stays if migration fails
      }
    })();
  }
  return migrationPromise;
}

async function openPdfCache(): Promise<Cache> {
  await ensureMigrated();
  return window.caches.open(OFFLINE_PDF_CACHE);
}

// ---------------------------------------------------------------------------
// Metadata store (localStorage) exposed as an external store
// ---------------------------------------------------------------------------
const EMPTY_ENTRIES: OfflinePdfEntry[] = [];
let metaSnapshot: OfflinePdfEntry[] | null = null;
const metaListeners = new Set<() => void>();

function parseOfflineMetadata(raw: string | null): OfflinePdfEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflinePdfEntry =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as OfflinePdfEntry).id === "string" &&
        typeof (item as OfflinePdfEntry).file_url === "string" &&
        typeof (item as OfflinePdfEntry).title === "string"
    );
  } catch {
    return [];
  }
}

function readOfflineMetadata(): OfflinePdfEntry[] {
  if (typeof window === "undefined") return EMPTY_ENTRIES;
  if (metaSnapshot) return metaSnapshot;
  try {
    metaSnapshot = parseOfflineMetadata(
      window.localStorage.getItem(OFFLINE_PDF_META_KEY)
    );
  } catch {
    metaSnapshot = [];
  }
  return metaSnapshot;
}

function notifyMeta(): void {
  for (const listener of metaListeners) listener();
}

function writeOfflineMetadata(entries: OfflinePdfEntry[]): void {
  if (typeof window === "undefined") return;
  metaSnapshot = entries;
  try {
    window.localStorage.setItem(OFFLINE_PDF_META_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage write errors (state stays in memory for this session)
  }
  try {
    window.dispatchEvent(new CustomEvent(OFFLINE_PDF_EVENT));
  } catch {
    // ignore
  }
  notifyMeta();
}

function upsertMetadata(entry: OfflinePdfEntry): void {
  const rest = readOfflineMetadata().filter((e) => e.id !== entry.id);
  writeOfflineMetadata([entry, ...rest]);
}

function subscribeMeta(listener: () => void): () => void {
  metaListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === OFFLINE_PDF_META_KEY) {
      metaSnapshot = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    metaListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

let reconcilePromise: Promise<void> | null = null;

/** Drop metadata rows whose PDF was evicted from the cache (once per session). */
function reconcileOfflineMetadata(): Promise<void> {
  if (!isOfflineCacheSupported()) return Promise.resolve();
  if (!reconcilePromise) {
    reconcilePromise = (async () => {
      try {
        const cache = await openPdfCache();
        const keys = await cache.keys();
        const cachedUrls = new Set(keys.map((req) => req.url));
        const local = readOfflineMetadata();
        const filtered = local.filter((entry) => cachedUrls.has(entry.file_url));
        if (filtered.length !== local.length) writeOfflineMetadata(filtered);
      } catch {
        // ignore
      }
    })();
  }
  return reconcilePromise;
}

// ---------------------------------------------------------------------------
// Cache I/O
// ---------------------------------------------------------------------------
export async function getOfflinePdfBlob(fileUrl: string): Promise<Blob | null> {
  if (!isOfflineCacheSupported() || !fileUrl) return null;
  try {
    const cache = await openPdfCache();
    const match = await cache.match(fileUrl, { ignoreVary: true });
    if (!match) return null;
    const buffer = await match.arrayBuffer();
    if (buffer.byteLength === 0) return null;
    // Always force the PDF MIME type so Chromium opens its PDF viewer
    // (an empty/octet-stream type makes it refuse or download instead).
    return new Blob([buffer], { type: "application/pdf" });
  } catch {
    return null;
  }
}

function buildEntry(
  resource: PublicResource,
  context: OfflineContext,
  byteLength: number
): OfflinePdfEntry {
  return {
    id: resource.id,
    module_id: resource.module_id,
    module_name: context.moduleName,
    semester_code: context.semesterCode,
    category: resource.category,
    title: resource.title,
    uploader_name: resource.uploader_name,
    file_url: resource.file_url,
    storage_path: resource.storage_path,
    file_size_bytes: resource.file_size_bytes || byteLength,
    created_at: resource.created_at,
    saved_at: new Date().toISOString(),
  };
}

export type FetchAndCacheResult =
  | { ok: true; blob: Blob; fromCache: boolean }
  | { ok: false; error: string; aborted?: boolean; cause?: unknown };

/**
 * Returns the PDF from ia-pdfs-v1 if present; otherwise downloads it with a
 * CORS request (non-opaque, readable), stores it in ia-pdfs-v1 and records it.
 */
export async function fetchAndCachePdf(
  resource: PublicResource,
  context: OfflineContext,
  options: { signal?: AbortSignal; enforceSoftCap?: boolean } = {}
): Promise<FetchAndCacheResult> {
  if (!isOfflineCacheSupported()) {
    return {
      ok: false,
      error: "Le stockage hors ligne n'est pas disponible sur ce navigateur.",
    };
  }

  const cached = await getOfflinePdfBlob(resource.file_url);
  if (cached) {
    if (!readOfflineMetadata().some((e) => e.id === resource.id)) {
      upsertMetadata(buildEntry(resource, context, cached.size));
    }
    return { ok: true, blob: cached, fromCache: true };
  }

  if (options.enforceSoftCap) {
    const total = readOfflineMetadata().reduce(
      (sum, e) => sum + (Number(e.file_size_bytes) || 0),
      0
    );
    if (total + (resource.file_size_bytes || 0) > AUTO_CACHE_SOFT_CAP_BYTES) {
      return {
        ok: false,
        error: "Limite de mise en cache automatique atteinte.",
        cause: "Auto-cache soft cap reached",
      };
    }
  }

  try {
    const response = await fetch(resource.file_url, {
      mode: "cors",
      credentials: "omit",
      signal: options.signal,
    });
    if (!response.ok || response.type === "opaque") {
      return {
        ok: false,
        error: "Impossible de télécharger ce PDF pour le mode hors ligne.",
        cause: `HTTP ${response.status} ${response.statusText} (type: ${response.type})`,
      };
    }

    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    if (
      contentType &&
      !contentType.includes("pdf") &&
      !contentType.includes("octet-stream")
    ) {
      return {
        ok: false,
        error: "Réponse invalide lors de la mise en cache du PDF.",
        cause: `Unexpected content-type: ${contentType}`,
      };
    }

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength === 0) {
      return { ok: false, error: "Le fichier téléchargé est vide.", cause: "Empty response body (0 bytes)" };
    }

    const blob = new Blob([buffer], { type: "application/pdf" });
    const cache = await openPdfCache();
    await cache.put(
      resource.file_url,
      new Response(blob, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Length": String(buffer.byteLength),
          "Accept-Ranges": "bytes",
        },
      })
    );

    upsertMetadata(buildEntry(resource, context, buffer.byteLength));
    return { ok: true, blob, fromCache: false };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false, error: "Téléchargement annulé.", aborted: true, cause: err };
    }
    if (err instanceof DOMException && err.name === "QuotaExceededError") {
      return {
        ok: false,
        error: "Espace de stockage du navigateur insuffisant pour ce PDF.",
        cause: err,
      };
    }
    return {
      ok: false,
      error: "Connexion indisponible ou erreur lors du téléchargement hors ligne.",
      cause: err,
    };
  }
}

export async function savePdfOffline(
  resource: PublicResource,
  context: OfflineContext
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetchAndCachePdf(resource, context);
  return res.ok ? { ok: true } : { ok: false, error: res.error };
}

export async function removePdfOffline(
  resourceId: string,
  fileUrl: string
): Promise<void> {
  if (isOfflineCacheSupported() && fileUrl) {
    try {
      const cache = await openPdfCache();
      await cache.delete(fileUrl, { ignoreVary: true });
    } catch {
      // Ignore cache delete errors
    }
  }
  writeOfflineMetadata(
    readOfflineMetadata().filter(
      (item) => item.id !== resourceId && item.file_url !== fileUrl
    )
  );
}

export async function clearAllOfflinePdfs(): Promise<void> {
  if (isOfflineCacheSupported()) {
    try {
      await ensureMigrated();
      await window.caches.delete(OFFLINE_PDF_CACHE);
      for (const legacy of LEGACY_PDF_CACHES) {
        await window.caches.delete(legacy);
      }
    } catch {
      // Ignore cache clear errors
    }
  }
  writeOfflineMetadata([]);
}

// ---------------------------------------------------------------------------
// Storage helpers
// ---------------------------------------------------------------------------
let persistRequested = false;

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === "undefined") return false;
  try {
    const storage = navigator.storage;
    if (!storage?.persist) return false;
    if (await storage.persisted?.()) return true;
    if (persistRequested) return false;
    persistRequested = true;
    return await storage.persist();
  } catch {
    return false;
  }
}

export async function getStorageEstimate(): Promise<{
  usage: number;
  quota: number;
} | null> {
  try {
    const est = await navigator.storage?.estimate?.();
    if (!est || typeof est.usage !== "number" || typeof est.quota !== "number") {
      return null;
    }
    return { usage: est.usage, quota: est.quota };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Batch download jobs (per module / whole semester), shared across components
// ---------------------------------------------------------------------------
export interface OfflineJobState {
  key: string;
  total: number;
  done: number;
  failed: number;
  running: boolean;
  cancelled: boolean;
  lastError: string | null;
}

const jobs = new Map<string, OfflineJobState>();
const jobControllers = new Map<string, AbortController>();
const jobListeners = new Set<() => void>();

function setJob(state: OfflineJobState): void {
  jobs.set(state.key, state);
  for (const l of jobListeners) l();
}

function subscribeJobs(listener: () => void): () => void {
  jobListeners.add(listener);
  return () => {
    jobListeners.delete(listener);
  };
}

export function useOfflineJob(key: string): OfflineJobState | null {
  return useSyncExternalStore(
    subscribeJobs,
    () => jobs.get(key) ?? null,
    () => null
  );
}

export function cancelOfflineJob(key: string): void {
  jobControllers.get(key)?.abort();
}

export function clearOfflineJob(key: string): void {
  if (jobs.get(key)?.running) return;
  jobs.delete(key);
  for (const l of jobListeners) l();
}

/**
 * Downloads every not-yet-cached PDF of `items` into ia-pdfs-v1 with a small
 * concurrency limit so mobile browsers don't choke. Cancelable via AbortController.
 */
export async function startOfflineJob(
  key: string,
  items: OfflineBatchItem[],
  concurrency = DEFAULT_CONCURRENCY
): Promise<OfflineJobState> {
  const existing = jobs.get(key);
  if (existing?.running) return existing;

  void requestPersistentStorage();

  const saved = new Set(readOfflineMetadata().map((e) => e.id));
  const pending = items.filter((item) => !saved.has(item.resource.id));
  const controller = new AbortController();
  jobControllers.set(key, controller);

  let state: OfflineJobState = {
    key,
    total: pending.length,
    done: 0,
    failed: 0,
    running: pending.length > 0,
    cancelled: false,
    lastError: null,
  };
  setJob(state);
  if (pending.length === 0) {
    jobControllers.delete(key);
    return state;
  }

  let cursor = 0;
  const worker = async () => {
    while (!controller.signal.aborted) {
      const index = cursor++;
      if (index >= pending.length) return;
      const item = pending[index];
      const res = await fetchAndCachePdf(item.resource, item.context, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      state = res.ok
        ? { ...state, done: state.done + 1 }
        : { ...state, failed: state.failed + 1, lastError: res.error };
      setJob(state);
      if (!res.ok && /stockage|quota/i.test(res.error)) {
        controller.abort(); // storage full: stop early
        return;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, pending.length) }, worker)
  );

  state = {
    ...state,
    running: false,
    cancelled: controller.signal.aborted && state.done + state.failed < state.total,
  };
  setJob(state);
  jobControllers.delete(key);
  return state;
}

// ---------------------------------------------------------------------------
// React hook
// ---------------------------------------------------------------------------
const noopSubscribe = () => () => {};

export function useOfflinePdfs() {
  const supported = useSyncExternalStore(
    noopSubscribe,
    isOfflineCacheSupported,
    () => false
  );
  const entries = useSyncExternalStore(
    subscribeMeta,
    readOfflineMetadata,
    () => EMPTY_ENTRIES
  );
  const isOnline = useOnlineStatus();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void reconcileOfflineMetadata();
  }, []);

  const savedIds = useMemo(
    () => new Set(entries.map((entry) => entry.id)),
    [entries]
  );

  const totalBytes = useMemo(
    () =>
      entries.reduce(
        (sum, entry) => sum + (Number(entry.file_size_bytes) || 0),
        0
      ),
    [entries]
  );

  const save = useCallback(
    async (resource: PublicResource, context: OfflineContext) => {
      setErrorMsg(null);
      setBusyId(resource.id);
      try {
        void requestPersistentStorage();
        const res = await savePdfOffline(resource, context);
        if (!res.ok && res.error) setErrorMsg(res.error);
        return res;
      } finally {
        setBusyId(null);
      }
    },
    []
  );

  const remove = useCallback(async (resourceId: string, fileUrl: string) => {
    setErrorMsg(null);
    setBusyId(resourceId);
    try {
      await removePdfOffline(resourceId, fileUrl);
    } finally {
      setBusyId(null);
    }
  }, []);

  const clearAll = useCallback(async () => {
    setErrorMsg(null);
    await clearAllOfflinePdfs();
  }, []);

  const clearError = useCallback(() => setErrorMsg(null), []);

  return {
    supported,
    isOnline,
    entries,
    savedIds,
    totalBytes,
    busyId,
    errorMsg,
    clearError,
    save,
    remove,
    clearAll,
  };
}
