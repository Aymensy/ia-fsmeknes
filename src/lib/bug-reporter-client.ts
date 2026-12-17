"use client";

import type { BugReportCategory } from "@/lib/types";

export interface BugClientContext {
  semester?: string | null;
  module_code?: string | null;
  module_name?: string | null;
  resource_id?: string | null;
  resource_title?: string | null;
}

const MAX_SESSION_REPORTS = 20;
const reportedKeys = new Set<string>();
let activeClientContext: BugClientContext = {};

const EXTENSION_URL_RE =
  /(?:chrome-extension|moz-extension|safari-extension|safari-web-extension|edge-extension|webkit-masked-url):\/\//i;

const IGNORED_MESSAGE_PATTERNS: RegExp[] = [
  /ResizeObserver loop (?:limit exceeded|completed with undelivered notifications)/i,
  /\bAbortError\b/i,
  /The operation was aborted/i,
  /signal is aborted/i,
  /The user aborted a request/i,
  /NEXT_REDIRECT/,
  /NEXT_NOT_FOUND/,
];

export function setBugClientContext(ctx: BugClientContext): void {
  const cleaned: BugClientContext = {};
  if (ctx.semester) cleaned.semester = ctx.semester;
  if (ctx.module_code) cleaned.module_code = ctx.module_code;
  if (ctx.module_name) cleaned.module_name = ctx.module_name;
  if (ctx.resource_id) cleaned.resource_id = ctx.resource_id;
  if (ctx.resource_title) cleaned.resource_title = ctx.resource_title;
  activeClientContext = cleaned;
}

export function getBugClientContext(): Record<string, string> | null {
  const entries = Object.entries(activeClientContext).filter(
    ([, value]) => typeof value === "string" && value.trim().length > 0
  ) as Array<[string, string]>;
  if (entries.length === 0) return null;
  return Object.fromEntries(entries);
}

export function getClientViewport(): string | null {
  if (typeof window === "undefined") return null;
  const w = Math.round(window.innerWidth);
  const h = Math.round(window.innerHeight);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return null;
  }
  return `${w}x${h}`;
}

export function getClientPageUrl(): string {
  if (typeof window === "undefined") return "/";
  return window.location.href.slice(0, 500);
}

export function isIgnoredClientError(
  message: string,
  sourceOrStack?: string | null
): boolean {
  const trimmed = message.trim();
  if (!trimmed) return true;

  if (
    /^Script error\.?$/i.test(trimmed) &&
    (!sourceOrStack || !sourceOrStack.trim())
  ) {
    return true;
  }

  if (EXTENSION_URL_RE.test(trimmed)) {
    return true;
  }

  if (sourceOrStack && EXTENSION_URL_RE.test(sourceOrStack)) {
    return true;
  }

  return IGNORED_MESSAGE_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function sendAutoBugReport(params: {
  category: Extract<BugReportCategory, "runtime_error" | "render_error" | "api_error" | "other">;
  message: string;
  stack_trace?: string | null;
  context?: Record<string, unknown> | null;
}): void {
  if (typeof window === "undefined") return;
  // Offline: network failures are expected, never queue/send reports
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  try {
    const cleanMessage = params.message.trim().slice(0, 1000);
    const cleanStack = params.stack_trace
      ? params.stack_trace.trim().slice(0, 4000)
      : null;

    if (isIgnoredClientError(cleanMessage, cleanStack)) {
      return;
    }

    if (reportedKeys.size >= MAX_SESSION_REPORTS) {
      return;
    }

    const sessionKey = `${params.category}|${cleanMessage.slice(0, 160)}|${window.location.pathname}`;
    if (reportedKeys.has(sessionKey)) {
      return;
    }
    reportedKeys.add(sessionKey);

    const baseContext = getBugClientContext();
    const mergedContext =
      baseContext || params.context
        ? { ...(baseContext ?? {}), ...(params.context ?? {}) }
        : null;

    const payload = JSON.stringify({
      source: "auto",
      category: params.category,
      message: cleanMessage,
      stack_trace: cleanStack,
      page_url: getClientPageUrl(),
      viewport: getClientViewport(),
      context: mergedContext,
    });

    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const sent = navigator.sendBeacon(
        "/api/report-bug",
        new Blob([payload], { type: "application/json" })
      );
      if (sent) return;
    }

    fetch("/api/report-bug", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {
      // Never propagate error reporting failures
    });
  } catch {
    // Never throw inside error reporting
  }
}
