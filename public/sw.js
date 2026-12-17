/* IA FS Meknès — Service Worker
 * Caches:
 *  - ia-shell-*  : app shell (HTML "/", Next.js static chunks, RSC payloads, icons, fonts, manifest)
 *  - ia-data-*   : public read-only API data (announcements, countdown, reaction counts)
 *  - ia-pdfs-v1  : PDFs saved offline by the student — PERSISTENT across deployments
 * Push + notificationclick handlers live at the bottom of this file (unchanged).
 */
const SHELL_CACHE = "ia-shell-v3"; // v3: iOS/WebKit fixes (drops any stale cached chunks)
const DATA_CACHE = "ia-data-v1";
const PDF_CACHE = "ia-pdfs-v1";
// Older cache names that hold student PDFs: migrated into PDF_CACHE, never just dropped.
const LEGACY_PDF_CACHES = ["ia-fsmeknes-offline-pdfs-v1"];
const KEEP_CACHES = [SHELL_CACHE, DATA_CACHE, PDF_CACHE];

const NAVIGATION_TIMEOUT_MS = 6000;

const STATIC_ASSETS = [
  "/manifest.webmanifest",
  "/favicon.ico",
  "/favicon.ico?v=2",
  "/icons/icon.svg?v=2",
  "/icons/icon-192x192.png?v=2",
  "/icons/icon-512x512.png?v=2",
  "/icons/apple-touch-icon.png?v=2",
  // Self-hosted PDF.js worker: PDF previews work offline from the first visit
  "/pdf.worker.min.mjs",
];

const PDFJS_WORKER_PATH = "/pdf.worker.min.mjs";

// Public read-only data endpoints (GET only) cached network-first.
const DATA_API_PATHS = [
  "/api/announcements",
  "/api/countdown",
  "/api/announcements/react",
];

const PROTECTED_PREFIXES = ["/admin", "/chef", "/delegate"];

// Supabase Storage bucket holding the academic PDFs.
const PDF_STORAGE_MARKER = "/storage/v1/object/public/academic-files/";

function buildOfflineHtml(title, message) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Hors ligne — IA FS Meknès</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #F8F9FB;
      color: #111827;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      padding: 24px;
    }
    @media (prefers-color-scheme: dark) {
      body { background: #0B1220; color: #E5E7EB; }
      .card { background: #111A2E !important; border-color: #24324F !important; }
      p { color: #94A3B8 !important; }
    }
    .card {
      max-width: 420px;
      background: #FFFFFF;
      border: 1px solid #DDE3EE;
      border-radius: 4px;
      padding: 24px;
      box-shadow: 3px 3px 0 #1B4DFF;
    }
    .tag {
      color: #1B4DFF;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    h1 {
      font-size: 18px;
      margin: 10px 0 8px;
    }
    p {
      font-size: 13px;
      line-height: 1.5;
      color: #475569;
      margin: 0 0 16px;
    }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; }
    button, a.btn {
      background: #1B4DFF;
      color: #FFFFFF;
      border: 1px solid #1B4DFF;
      border-radius: 3px;
      padding: 10px 16px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      text-decoration: none;
    }
    a.btn.secondary { background: transparent; color: #1B4DFF; }
  </style>
</head>
<body>
  <div class="card">
    <div class="tag">[ HORS LIGNE • IA FS MEKNÈS ]</div>
    <h1>${title}</h1>
    <p>${message}</p>
    <div class="actions">
      <button onclick="window.location.reload()">Réessayer</button>
      <a class="btn secondary" href="/">Accueil</a>
    </div>
  </div>
</body>
</html>`;
}

function offlineHtmlResponse(title, message) {
  return new Response(buildOfflineHtml(title, message), {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

function isProtectedPath(pathname) {
  return PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
}

function isCacheableResponse(response) {
  return Boolean(response && response.ok && response.type === "basic");
}

async function putInCache(cacheName, key, response) {
  try {
    const cache = await caches.open(cacheName);
    await cache.put(key, response);
  } catch {
    // Ignore quota / cache write errors
  }
}

async function migrateLegacyPdfCaches() {
  const existing = await caches.keys();
  for (const legacyName of LEGACY_PDF_CACHES) {
    if (!existing.includes(legacyName)) continue;
    try {
      const legacy = await caches.open(legacyName);
      const target = await caches.open(PDF_CACHE);
      const requests = await legacy.keys();
      for (const req of requests) {
        const already = await target.match(req, { ignoreVary: true });
        if (already) continue;
        const res = await legacy.match(req, { ignoreVary: true });
        if (res) await target.put(req, res);
      }
      await caches.delete(legacyName);
    } catch {
      // Keep the legacy cache if migration fails: never lose student PDFs.
    }
  }
}

/**
 * Stale-deployment safety: pages (or installed PWAs) still running the previous
 * build keep requesting its hashed lazy chunks, which production no longer
 * serves (404 → ChunkLoadError). Before an old shell generation is deleted,
 * its immutable /_next/static/ files are carried into the current shell cache
 * (pruneStaleStaticAssets drops them after 7 days). Stale HTML / RSC payloads
 * are not carried over.
 */
async function carryOverImmutableAssets(oldCacheName) {
  try {
    const oldCache = await caches.open(oldCacheName);
    const target = await caches.open(SHELL_CACHE);
    const requests = await oldCache.keys();
    for (const req of requests) {
      if (!new URL(req.url).pathname.startsWith("/_next/static/")) continue;
      if (await target.match(req, { ignoreVary: true })) continue;
      const res = await oldCache.match(req, { ignoreVary: true });
      if (res) await target.put(req, res);
    }
  } catch {
    // Best effort: a missing chunk is still recovered client-side (reload once)
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.all(
          STATIC_ASSETS.map((url) => cache.add(url).catch(() => undefined))
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    migrateLegacyPdfCaches()
      .catch(() => undefined)
      .then(() => caches.keys())
      .then((keys) =>
        Promise.all(
          keys
            // Only shell/data generations are cleaned up. The PDF cache (and any
            // legacy PDF cache that failed to migrate) is never deleted here.
            .filter(
              (k) =>
                !KEEP_CACHES.includes(k) &&
                !LEGACY_PDF_CACHES.includes(k) &&
                (k.startsWith("ia-shell-") ||
                  k.startsWith("ia-data-") ||
                  k.startsWith("ia-fsmeknes-v"))
            )
            .map((k) =>
              (k.startsWith("ia-shell-") ? carryOverImmutableAssets(k) : Promise.resolve())
                .then(() => caches.delete(k))
            )
        )
      )
      .then(() => self.clients.claim())
  );
});

// ---------------------------------------------------------------------------
// Warm-up: the page posts the same-origin assets it already loaded (first visit
// happens before the SW controls the page) so the shell works offline at once.
// ---------------------------------------------------------------------------
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "CACHE_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(
      warmShellCache(data.urls).then(() =>
        data.prune ? pruneStaleStaticAssets(data.urls) : undefined
      )
    );
  }
});

async function warmShellCache(urls) {
  const cache = await caches.open(SHELL_CACHE);
  const unique = Array.from(new Set(urls)).slice(0, 200);
  await Promise.all(
    unique.map(async (raw) => {
      try {
        const url = new URL(raw, self.location.origin);
        if (url.origin !== self.location.origin) return;
        const isPage = url.pathname === "/";
        const isStatic =
          url.pathname.startsWith("/_next/static/") ||
          url.pathname.startsWith("/icons/") ||
          url.pathname.startsWith("/fonts/");
        if (!isPage && !isStatic) return;

        const key = isPage ? "/" : url.href;
        // Only fetch what is missing (no duplicate network usage)
        const hit = await cache.match(key, { ignoreVary: true });
        if (hit) return;
        const response = await fetch(
          isPage ? "/" : url.href,
          isPage
            ? {
                cache: "no-store",
                credentials: "same-origin",
                headers: {
                  Accept:
                    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                },
              }
            : { credentials: "same-origin" }
        );
        if (isCacheableResponse(response)) {
          await cache.put(key, response);
        }
      } catch {
        // Ignore individual warm-up failures
      }
    })
  );
}

// Drop old-deployment chunks: not used by the current home page and cached > 7 days ago.
const STALE_STATIC_MS = 7 * 24 * 60 * 60 * 1000;

async function pruneStaleStaticAssets(currentUrls) {
  try {
    const keep = new Set(
      currentUrls.map((u) => {
        try {
          return new URL(u, self.location.origin).href;
        } catch {
          return u;
        }
      })
    );
    const cache = await caches.open(SHELL_CACHE);
    const now = Date.now();
    for (const req of await cache.keys()) {
      const url = new URL(req.url);
      if (!url.pathname.startsWith("/_next/static/") || keep.has(req.url)) continue;
      const res = await cache.match(req);
      const date = res ? Date.parse(res.headers.get("date") || "") : NaN;
      if (Number.isNaN(date) || now - date > STALE_STATIC_MS) {
        await cache.delete(req);
      }
    }
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// PDF cache (ia-pdfs-v1) with HTTP Range support (iOS Safari PDF viewer)
// ---------------------------------------------------------------------------
function rangeNotSatisfiable(size) {
  return new Response(null, {
    status: 416,
    statusText: "Range Not Satisfiable",
    headers: { "Content-Range": `bytes */${size}` },
  });
}

async function buildPdfResponse(request, cached) {
  const rangeHeader = request.headers.get("range");
  if (!rangeHeader) {
    return cached;
  }

  const buffer = await cached.arrayBuffer();
  const size = buffer.byteLength;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match || (match[1] === "" && match[2] === "")) {
    return rangeNotSatisfiable(size);
  }

  let start;
  let end;
  if (match[1] === "") {
    // Suffix range: last N bytes
    const suffix = parseInt(match[2], 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return rangeNotSatisfiable(size);
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = parseInt(match[1], 10);
    end = match[2] === "" ? size - 1 : Math.min(parseInt(match[2], 10), size - 1);
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= size || start > end) {
    return rangeNotSatisfiable(size);
  }

  const slice = buffer.slice(start, end + 1);
  return new Response(slice, {
    status: 206,
    statusText: "Partial Content",
    headers: {
      "Content-Type": "application/pdf",
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(slice.byteLength),
      "Accept-Ranges": "bytes",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

async function handlePdfRequest(request) {
  try {
    const cache = await caches.open(PDF_CACHE);
    const cached = await cache.match(request.url, { ignoreVary: true });
    if (cached) {
      return await buildPdfResponse(request, cached);
    }
  } catch {
    // Fall through to network
  }
  return fetch(request);
}

// ---------------------------------------------------------------------------
// Strategies
// ---------------------------------------------------------------------------
async function networkFirstNavigation(request, url) {
  const cacheKey = url.pathname === "/" && !url.search ? "/" : request.url;
  const cached =
    (await caches.match(cacheKey, { ignoreVary: true })) ||
    (url.pathname === "/" ? await caches.match("/", { ignoreVary: true }) : undefined);

  const networkPromise = fetch(request.url, {
    cache: "no-store",
    credentials: "same-origin",
    headers: {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
  }).then((response) => {
    if (isCacheableResponse(response) && !response.redirected) {
      const copy = response.clone();
      void putInCache(SHELL_CACHE, cacheKey, copy);
    }
    return response;
  });

  if (!cached) {
    try {
      return await networkPromise;
    } catch {
      return offlineHtmlResponse(
        "Connexion internet indisponible",
        "Cette page n'a pas encore été enregistrée sur cet appareil. Connectez-vous une première fois pour activer le mode hors-ligne."
      );
    }
  }

  // Cached copy exists: prefer fresh network, but never hang on a dead connection.
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(cached);
      }
    }, NAVIGATION_TIMEOUT_MS);

    networkPromise
      .then((response) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(response && response.status < 500 ? response : cached);
      })
      .catch(() => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(cached);
      });
  });
}

async function networkOnlyProtectedNavigation(request) {
  try {
    return await fetch(request);
  } catch {
    return offlineHtmlResponse(
      "Connexion requise",
      "L'espace Administration / Chef / Délégué nécessite une connexion internet. Les cours téléchargés et la recherche restent disponibles depuis l'accueil."
    );
  }
}

async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request);
    if (isCacheableResponse(response)) {
      const copy = response.clone();
      void putInCache(cacheName, request.url, copy);
    }
    return response;
  } catch (err) {
    const cached = await caches.match(request.url, { ignoreVary: true });
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (isCacheableResponse(response)) {
    const copy = response.clone();
    void putInCache(SHELL_CACHE, request, copy);
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Never intercept non-GET requests
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Academic PDFs on Supabase Storage: serve from ia-pdfs-v1 when saved offline
  // (with Range / 206 support), otherwise straight to the network.
  if (
    url.origin !== self.location.origin &&
    url.pathname.includes(PDF_STORAGE_MARKER)
  ) {
    event.respondWith(handlePdfRequest(request));
    return;
  }

  // Never intercept other cross-origin requests (Supabase API, audio, images…)
  if (url.origin !== self.location.origin) return;

  // Byte-range media requests (iOS Safari audio) go straight to the network
  if (request.headers.has("range")) return;

  // Never intercept the SW script itself
  if (url.pathname === "/sw.js") return;

  // Public read-only API data: network-first with cache fallback
  if (DATA_API_PATHS.includes(url.pathname)) {
    event.respondWith(networkFirst(request, DATA_CACHE));
    return;
  }

  // Other API routes are online-only (uploads, reports, admin…)
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return;

  // Protected Admin / Chef / Delegate routes: never cached
  if (isProtectedPath(url.pathname)) {
    if (request.mode === "navigate") {
      event.respondWith(networkOnlyProtectedNavigation(request));
    }
    return;
  }

  // HTML navigations: network-first, cache fallback (instant offline boot)
  if (request.mode === "navigate") {
    event.respondWith(networkFirstNavigation(request, url));
    return;
  }

  // Next.js RSC payloads (router.refresh / client navigations): network-first
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) {
    event.respondWith(networkFirst(request, SHELL_CACHE));
    return;
  }

  // PDF.js worker: unhashed URL → network-first (stays in sync with the
  // library after upgrades), cached copy when offline
  if (url.pathname === PDFJS_WORKER_PATH) {
    event.respondWith(networkFirst(request, SHELL_CACHE));
    return;
  }

  // Cache-first strictly for immutable/versioned static assets
  const isStaticAsset =
    url.pathname.startsWith("/pdfjs/") ||
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/fonts/") ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/favicon.ico" ||
    request.destination === "font";

  if (isStaticAsset) {
    event.respondWith(cacheFirst(request));
    return;
  }
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "Informatique Appliquée • FS Meknès",
    body: "Nouvelle annonce publiée sur la plateforme.",
    url: "/",
    icon: "/icons/icon-192x192.png?v=2",
    badge: "/icons/icon-192x192.png?v=2",
    tag: "ia-fsmeknes-announcement",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          ...payload,
          ...parsed,
          icon: parsed.icon || "/icons/icon-192x192.png?v=2",
          badge: parsed.badge || "/icons/icon-192x192.png?v=2",
        };
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon,
      badge: payload.badge,
      tag: payload.tag,
      data: { url: payload.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (
            client.url.startsWith(self.location.origin) &&
            "focus" in client
          ) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
