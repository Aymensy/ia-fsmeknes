"use client";

const STORAGE_UID_KEY = "ia_fsm_device_uid";
const CHARTER_ACCEPTED_KEY = "ia_fsm_charter_v1";
const IDB_NAME = "ia_fsm_fp_db";
const IDB_STORE = "kv";

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function readCookieUid(): string | null {
  try {
    const match = document.cookie.match(
      new RegExp(`(?:^|;\\s*)${STORAGE_UID_KEY}=([^;]+)`)
    );
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

function writeCookieUid(uid: string): void {
  try {
    document.cookie = `${STORAGE_UID_KEY}=${encodeURIComponent(
      uid
    )}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // Ignore cookie write errors
  }
}

function readIndexedDbUid(): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      if (!("indexedDB" in window)) {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(IDB_STORE, "readonly");
          const getReq = tx.objectStore(IDB_STORE).get(STORAGE_UID_KEY);
          getReq.onsuccess = () => {
            resolve(typeof getReq.result === "string" ? getReq.result : null);
            db.close();
          };
          getReq.onerror = () => {
            resolve(null);
            db.close();
          };
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeIndexedDbUid(uid: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      if (!("indexedDB" in window)) {
        resolve();
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(IDB_STORE, "readwrite");
          tx.objectStore(IDB_STORE).put(uid, STORAGE_UID_KEY);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          resolve();
        }
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Multi-layer persistent UID synchronized across localStorage, IndexedDB, and cookies.
 */
async function getOrCreatePersistentUid(): Promise<string> {
  let lsUid: string | null = null;
  try {
    lsUid = window.localStorage.getItem(STORAGE_UID_KEY);
  } catch {
    lsUid = null;
  }

  const cookieUid = readCookieUid();
  const idbUid = await readIndexedDbUid();

  const uid = lsUid || idbUid || cookieUid || generateUuid();

  try {
    if (lsUid !== uid) window.localStorage.setItem(STORAGE_UID_KEY, uid);
  } catch {
    // Ignore storage quota errors
  }

  if (cookieUid !== uid) writeCookieUid(uid);
  if (idbUid !== uid) await writeIndexedDbUid(uid);

  return uid;
}

function collectCanvasFingerprint(): string {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = 48;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "no-canvas";

    ctx.textBaseline = "top";
    ctx.font = "14px 'Arial', sans-serif";
    ctx.fillStyle = "#EEF2FF";
    ctx.fillRect(0, 0, 240, 48);
    ctx.fillStyle = "#1B4DFF";
    ctx.fillText("IA-FS-Meknes•UMI#2026", 8, 8);
    ctx.strokeStyle = "#111827";
    ctx.beginPath();
    ctx.arc(195, 24, 14, 0, Math.PI * 1.5);
    ctx.stroke();

    return canvas.toDataURL().slice(-120);
  } catch {
    return "canvas-err";
  }
}

function collectWebGLFingerprint(): string {
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl") ||
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
    if (!gl) return "no-webgl";

    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    if (!debugInfo) {
      return `${gl.getParameter(gl.VENDOR)}|${gl.getParameter(gl.RENDERER)}`;
    }
    const vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
    const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
    return `${vendor}|${renderer}`;
  } catch {
    return "webgl-err";
  }
}

async function hash16Hex(input: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0")
    )
      .join("")
      .slice(0, 16);
  }

  // Deterministic 64-bit FNV-1a fallback when WebCrypto subtle is unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const p2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `${p1}${p2}`.slice(0, 16);
}

let inMemoryDeviceId: string | null = null;

/**
 * Generates deterministic, persistent device_id combining hardware/browser signals + multi-store UID.
 * Format: <16-hex-hw>-<16-hex-uid>
 */
export async function getDeviceId(): Promise<string> {
  if (typeof window === "undefined") {
    return "0000000000000000-0000000000000000";
  }
  if (inMemoryDeviceId) return inMemoryDeviceId;

  const uid = await getOrCreatePersistentUid();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const hardwareSignals = [
    collectCanvasFingerprint(),
    collectWebGLFingerprint(),
    `${window.screen.width}x${window.screen.height}x${window.screen.colorDepth}`,
    String(window.devicePixelRatio || 1),
    tz,
    navigator.platform || "unknown",
    String(navigator.hardwareConcurrency || 0),
    navigator.language || "fr",
  ].join("::");

  const [hwHash, uidHash] = await Promise.all([
    hash16Hex(hardwareSignals),
    hash16Hex(uid),
  ]);

  inMemoryDeviceId = `${hwHash}-${uidHash}`;
  return inMemoryDeviceId;
}

export function hasAcceptedCharter(deviceId: string): boolean {
  try {
    const raw = window.localStorage.getItem(CHARTER_ACCEPTED_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { accepted?: boolean; device_id?: string };
    return Boolean(parsed.accepted && parsed.device_id === deviceId);
  } catch {
    return false;
  }
}

export function markCharterAccepted(deviceId: string): void {
  try {
    window.localStorage.setItem(
      CHARTER_ACCEPTED_KEY,
      JSON.stringify({
        accepted: true,
        device_id: deviceId,
        accepted_at: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore storage errors
  }
}
