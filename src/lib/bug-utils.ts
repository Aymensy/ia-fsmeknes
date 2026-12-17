import type { BugReportCategory, ManualBugCategory } from "@/lib/types";

export const BUG_CATEGORY_META: Record<
  BugReportCategory,
  { label: string; shortLabel: string; tone: "red" | "amber" | "blue" | "slate" }
> = {
  runtime_error: {
    label: "Erreur d'exécution JS",
    shortLabel: "Runtime JS",
    tone: "red",
  },
  render_error: {
    label: "Erreur de rendu React",
    shortLabel: "Rendu React",
    tone: "red",
  },
  api_error: {
    label: "Erreur API / réseau",
    shortLabel: "API / Réseau",
    tone: "amber",
  },
  pdf_broken: {
    label: "Fichier PDF cassé / introuvable",
    shortLabel: "PDF cassé",
    tone: "red",
  },
  wrong_category: {
    label: "Mauvais module ou catégorie",
    shortLabel: "Mauvaise catégorie",
    tone: "amber",
  },
  ui_bug: {
    label: "Problème d'affichage",
    shortLabel: "Affichage UI",
    tone: "blue",
  },
  upload_issue: {
    label: "Problème de partage / téléchargement",
    shortLabel: "Partage / Envoi",
    tone: "amber",
  },
  other: {
    label: "Autre problème",
    shortLabel: "Autre",
    tone: "slate",
  },
};

export const MANUAL_BUG_CATEGORIES: Array<{
  value: ManualBugCategory;
  label: string;
}> = [
  { value: "pdf_broken", label: "Fichier PDF cassé / introuvable" },
  { value: "wrong_category", label: "Mauvais module ou catégorie" },
  { value: "ui_bug", label: "Problème d'affichage" },
  { value: "upload_issue", label: "Problème de partage / téléchargement" },
  { value: "other", label: "Autre problème" },
];

/**
 * Parses a raw User-Agent string into a concise human-readable browser + OS label.
 */
export function parseUserAgentShort(ua: string | null | undefined): string {
  if (!ua || !ua.trim()) return "Navigateur inconnu";

  let browser = "Navigateur";
  const edge = ua.match(/Edg(?:A|iOS)?\/(\d+)/);
  const firefox = ua.match(/FxiOS\/(\d+)|Firefox\/(\d+)/);
  const chrome = ua.match(/(?:Chrome|CriOS)\/(\d+)/);
  const safariVersion = ua.match(/Version\/(\d+)/);

  if (edge) {
    browser = `Edge ${edge[1]}`;
  } else if (firefox) {
    browser = `Firefox ${firefox[1] ?? firefox[2]}`;
  } else if (chrome && !/OPR|Opera/i.test(ua)) {
    browser = `Chrome ${chrome[1]}`;
  } else if (/OPR\/(\d+)/.test(ua)) {
    const opera = ua.match(/OPR\/(\d+)/);
    browser = opera ? `Opera ${opera[1]}` : "Opera";
  } else if (/Safari\//i.test(ua) && !/Chrome|Chromium|CriOS/i.test(ua)) {
    browser = safariVersion ? `Safari ${safariVersion[1]}` : "Safari";
  }

  let os = "";
  if (/iPhone/i.test(ua)) {
    os = "iPhone";
  } else if (/iPad/i.test(ua)) {
    os = "iPad";
  } else if (/Android/i.test(ua)) {
    os = "Android";
  } else if (/Windows NT/i.test(ua)) {
    os = "Windows";
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = "macOS";
  } else if (/Linux/i.test(ua)) {
    os = "Linux";
  }

  return os ? `${browser} • ${os}` : browser;
}

/**
 * Extracts a compact pathname + search representation from a full URL or relative path.
 */
export function formatBugPagePath(pageUrl: string): string {
  try {
    if (pageUrl.startsWith("/")) return pageUrl;
    const parsed = new URL(pageUrl);
    return `${parsed.pathname}${parsed.search}` || "/";
  } catch {
    return pageUrl;
  }
}
