import { casablancaInputToIso, formatCasablancaFr } from "@/lib/casablanca-time";
import type { Announcement } from "@/lib/types";

export type ExpiryPreset =
  | "keep"
  | "24h"
  | "3d"
  | "7d"
  | "14d"
  | "30d"
  | "custom"
  | "permanent";

export const EXPIRY_PRESET_OPTIONS: Array<{
  value: Exclude<ExpiryPreset, "keep">;
  label: string;
}> = [
  { value: "24h", label: "24 heures" },
  { value: "3d", label: "3 jours" },
  { value: "7d", label: "7 jours" },
  { value: "14d", label: "14 jours" },
  { value: "30d", label: "30 jours" },
  { value: "custom", label: "Jusqu'à une date…" },
  { value: "permanent", label: "Permanent (sans expiration)" },
];

const PRESET_DURATION_MS: Record<"24h" | "3d" | "7d" | "14d" | "30d", number> = {
  "24h": 24 * 3_600_000,
  "3d": 3 * 86_400_000,
  "7d": 7 * 86_400_000,
  "14d": 14 * 86_400_000,
  "30d": 30 * 86_400_000,
};

/**
 * Sorts announcements with pinned official notices first, then urgent priority,
 * then newest creation timestamp first. Returns a new array without mutating input.
 */
export function sortAnnouncements(list: Announcement[]): Announcement[] {
  return [...list].sort((a, b) => {
    if (a.is_official !== b.is_official) {
      return a.is_official ? -1 : 1;
    }
    if (a.priority !== b.priority) {
      return a.priority === "urgent" ? -1 : 1;
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

export function isAnnouncementExpired(
  a: Pick<Announcement, "expires_at">,
  nowMs: number = Date.now()
): boolean {
  if (!a.expires_at) return false;
  const parsed = Date.parse(a.expires_at);
  if (Number.isNaN(parsed)) return false;
  return parsed <= nowMs;
}

export function resolveExpiry(
  preset: ExpiryPreset,
  customInput: string,
  nowMs: number = Date.now()
): { ok: true; value: string | null | undefined } | { ok: false; error: string } {
  if (preset === "keep") {
    return { ok: true, value: undefined };
  }
  if (preset === "permanent") {
    return { ok: true, value: null };
  }
  if (preset === "custom") {
    const iso = casablancaInputToIso(customInput);
    if (!iso) {
      return { ok: false, error: "Date d'expiration invalide" };
    }
    const targetMs = Date.parse(iso);
    if (targetMs <= nowMs + 60_000) {
      return {
        ok: false,
        error: "La date d'expiration doit être dans le futur",
      };
    }
    if (targetMs > nowMs + 365 * 86_400_000) {
      return { ok: false, error: "Durée maximale : 365 jours" };
    }
    return { ok: true, value: iso };
  }
  return {
    ok: true,
    value: new Date(nowMs + PRESET_DURATION_MS[preset]).toISOString(),
  };
}

export function formatExpiryFr(iso: string): string {
  // Deterministic (SSR == Safari) to avoid hydration mismatches on iOS
  return formatCasablancaFr(iso, { year: false, time: true }) ?? iso.slice(0, 16);
}
