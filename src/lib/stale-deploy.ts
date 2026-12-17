/**
 * Stale-deployment recovery.
 *
 * After a new Vercel deploy, a page (or installed PWA) still running the
 * previous build asks for lazy chunks whose hashed files no longer exist on
 * production (404, no skew protection on Hobby). webpack then throws
 * `ChunkLoadError`, which would land students on the error screen.
 *
 * Recovery: drop the stale HTML / RSC entries from the shell caches (hashed
 * `/_next/static` files, icons and the PDF.js worker are immutable and kept;
 * `ia-pdfs-v1` / `ia-data-*` are never touched), ask the SW to update, then
 * reload once. A sessionStorage timestamp guarantees it can never loop.
 */

const RELOAD_GUARD_KEY = "ia-fsmeknes-stale-reload-at";
/** A second chunk failure within this window means a reload did not help. */
const RELOAD_GUARD_WINDOW_MS = 2 * 60 * 1000;

const CHUNK_ERROR_PATTERNS: RegExp[] = [
  /Loading chunk [\w-]+ failed/i,
  /Loading CSS chunk [\w-]+ failed/i,
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /Unable to preload CSS/i,
];

/** Immutable / versioned shell entries that stay valid across deployments. */
const KEEP_ON_CLEAR_RE =
  /^\/(?:_next\/static\/|icons\/|fonts\/|pdfjs\/|pdf\.worker\.min\.mjs$|manifest\.webmanifest$|favicon\.ico$)/;

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === "string") {
    return CHUNK_ERROR_PATTERNS.some((re) => re.test(error));
  }
  if (typeof error !== "object") return false;
  const { name, message } = error as { name?: unknown; message?: unknown };
  if (name === "ChunkLoadError") return true;
  return (
    typeof message === "string" && CHUNK_ERROR_PATTERNS.some((re) => re.test(message))
  );
}

function readGuard(): number {
  try {
    return Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeGuard(value: number): boolean {
  try {
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(value));
    return true;
  } catch {
    // No sessionStorage (strict privacy mode): never reload, it could loop
    return false;
  }
}

/** True when a recovery reload may still be attempted in this tab. */
export function canRecoverFromStaleDeployment(): boolean {
  if (typeof window === "undefined") return false;
  if (!navigator.onLine) return false; // reloading offline cannot fetch new chunks
  return Date.now() - readGuard() > RELOAD_GUARD_WINDOW_MS;
}

/** Remove stale HTML / RSC payloads from every `ia-shell-*` cache. */
export async function clearStaleShellCaches(): Promise<void> {
  if (typeof caches === "undefined") return;
  const names = (await caches.keys()).filter((name) => name.startsWith("ia-shell-"));
  await Promise.all(
    names.map(async (name) => {
      const cache = await caches.open(name);
      const requests = await cache.keys();
      await Promise.all(
        requests
          .filter((req) => {
            try {
              return !KEEP_ON_CLEAR_RE.test(new URL(req.url).pathname);
            } catch {
              return false;
            }
          })
          .map((req) => cache.delete(req))
      );
    })
  );
}

let recovering = false;

/**
 * Clear stale shell caches and reload once. Returns true when a reload was
 * scheduled (the caller should render a neutral "updating" state), false when
 * recovery is not possible (offline, guard already used, no storage).
 */
export function recoverFromStaleDeployment(): boolean {
  if (recovering) return true;
  if (!canRecoverFromStaleDeployment()) return false;
  if (!writeGuard(Date.now())) return false;
  recovering = true;

  const reload = () => window.location.reload();
  // Never let cache cleanup block the reload for long
  const fallback = window.setTimeout(reload, 3000);
  void (async () => {
    try {
      await clearStaleShellCaches();
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update().catch(() => undefined);
    } catch {
      // Best effort only
    } finally {
      window.clearTimeout(fallback);
      reload();
    }
  })();
  return true;
}
