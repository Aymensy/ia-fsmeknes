"use client";

import type {
  Announcement,
  AnnouncementReactionsMap,
  Module,
  PublicResource,
  Semester,
  SiteCountdown,
} from "@/lib/types";

const SNAPSHOT_KEY = "ia-fsmeknes-catalog-snapshot-v1";
const SNAPSHOT_VERSION = 1;

export interface CatalogData {
  semesters: Semester[];
  modules: Module[];
  resources: PublicResource[];
  announcements: Announcement[];
  reactionCounts: AnnouncementReactionsMap;
  countdown: SiteCountdown | null;
}

export interface CatalogSnapshot extends CatalogData {
  version: number;
  /** Server render time of the data (ISO) — used to pick the freshest copy. */
  generatedAt: string;
}

export function isCatalogEmpty(data: Pick<CatalogData, "modules" | "resources">): boolean {
  return data.modules.length === 0 && data.resources.length === 0;
}

export function loadCatalogSnapshot(): CatalogSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CatalogSnapshot> | null;
    if (
      !parsed ||
      parsed.version !== SNAPSHOT_VERSION ||
      typeof parsed.generatedAt !== "string" ||
      !Array.isArray(parsed.semesters) ||
      !Array.isArray(parsed.modules) ||
      !Array.isArray(parsed.resources)
    ) {
      return null;
    }
    return {
      version: SNAPSHOT_VERSION,
      generatedAt: parsed.generatedAt,
      semesters: parsed.semesters,
      modules: parsed.modules,
      resources: parsed.resources,
      announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
      reactionCounts:
        parsed.reactionCounts && typeof parsed.reactionCounts === "object"
          ? parsed.reactionCounts
          : {},
      countdown: parsed.countdown ?? null,
    };
  } catch {
    return null;
  }
}

export function saveCatalogSnapshot(data: CatalogData, generatedAt: string): void {
  if (typeof window === "undefined" || isCatalogEmpty(data)) return;
  try {
    const existing = loadCatalogSnapshot();
    if (existing && Date.parse(existing.generatedAt) > Date.parse(generatedAt)) {
      return; // never overwrite a fresher snapshot with older data
    }
    const snapshot: CatalogSnapshot = {
      version: SNAPSHOT_VERSION,
      generatedAt,
      ...data,
    };
    window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore quota / serialization errors
  }
}

/**
 * Decide whether the saved snapshot should replace server-provided props:
 * - props are empty (Supabase/network failure) and a snapshot exists, or
 * - props come from an older cached HTML page than the snapshot.
 */
export function shouldPreferSnapshot(
  props: Pick<CatalogData, "modules" | "resources">,
  propsGeneratedAt: string,
  snapshot: CatalogSnapshot | null
): boolean {
  if (!snapshot || isCatalogEmpty(snapshot)) return false;
  if (isCatalogEmpty(props)) return true;
  const propsMs = Date.parse(propsGeneratedAt);
  const snapMs = Date.parse(snapshot.generatedAt);
  if (Number.isNaN(propsMs) || Number.isNaN(snapMs)) return false;
  return snapMs > propsMs;
}
