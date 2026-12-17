import crypto from "crypto";
import { BUG_CATEGORY_META, formatBugPagePath, parseUserAgentShort } from "@/lib/bug-utils";
import type { BugReport, BugReportCategory } from "@/lib/types";

export const BUG_REPORT_SELECT =
  "id, source, status, category, message, stack_trace, page_url, user_agent, viewport, context, fingerprint, occurrence_count, last_seen_at, created_at, resolved_at, resolved_by";

/**
 * Normalizes volatile identifiers (UUIDs, hex hashes, multi-digit numbers) so
 * identical runtime/render errors resolve to the same deduplication fingerprint.
 */
export function normalizeBugMessage(message: string): string {
  return message
    .toLowerCase()
    .replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      "<uuid>"
    )
    .replace(/\b[0-9a-f]{16,}\b/gi, "<hex>")
    .replace(/\?[^\s)]+/g, "")
    .replace(/\b\d{2,}\b/g, "<num>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/**
 * Extracts a normalized lowercase pathname from a full URL or relative path.
 */
export function extractBugPathname(pageUrl: string): string {
  try {
    const parsed = pageUrl.startsWith("/")
      ? new URL(pageUrl, "https://ia-fsmeknes.vercel.app")
      : new URL(pageUrl);
    const pathname = parsed.pathname.toLowerCase();
    return pathname.length > 1 ? pathname.replace(/\/+$/, "") : "/";
  } catch {
    return pageUrl.split("?")[0]?.toLowerCase() || "/";
  }
}

/**
 * Computes a deterministic 16-char hex fingerprint for deduplicating auto errors.
 */
export function computeAutoBugFingerprint(
  category: BugReportCategory,
  message: string,
  pageUrl: string
): string {
  const raw = `${category}|${normalizeBugMessage(message)}|${extractBugPathname(pageUrl)}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

/**
 * Generates a unique fingerprint for each manual student report so distinct
 * user reports are never merged silently.
 */
export function computeManualBugFingerprint(): string {
  return `manual-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

/**
 * Sends a non-blocking Discord webhook alert when BUG_ALERT_WEBHOOK_URL is configured.
 * Silently skips if unset or if delivery fails so bug reporting never breaks.
 */
export async function sendBugAlertWebhook(report: BugReport): Promise<void> {
  const webhookUrl = process.env.BUG_ALERT_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(webhookUrl);
    if (parsedUrl.protocol !== "https:") return;
  } catch {
    return;
  }

  const categoryMeta = BUG_CATEGORY_META[report.category];
  const isAuto = report.source === "auto";
  const color = isAuto ? 0xdc2626 : 0x1b4dff;
  const prefix = isAuto ? "Erreur automatique" : "Signalement étudiant";
  const pagePath = formatBugPagePath(report.page_url).slice(0, 200);
  const deviceLabel = parseUserAgentShort(report.user_agent);
  const deviceField = report.viewport
    ? `${deviceLabel} (${report.viewport})`
    : deviceLabel;

  const payload = {
    username: "IA FS Meknès • Bug Tracker",
    embeds: [
      {
        title: `[${prefix}] ${categoryMeta?.label ?? report.category}`.slice(0, 200),
        description: report.message.slice(0, 500),
        color,
        url: "https://ia-fsmeknes.vercel.app/admin",
        fields: [
          {
            name: "Catégorie",
            value: categoryMeta?.shortLabel ?? report.category,
            inline: true,
          },
          {
            name: "Page",
            value: `\`${pagePath}\``,
            inline: true,
          },
          {
            name: "Appareil",
            value: deviceField.slice(0, 120),
            inline: true,
          },
        ],
        timestamp: report.created_at,
      },
    ],
  };

  try {
    await fetch(parsedUrl.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4_000),
      cache: "no-store",
    });
  } catch {
    // Never propagate webhook errors
  }
}
