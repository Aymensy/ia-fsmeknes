"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const CHECKLIST_STORAGE_KEY = "ia-fsmeknes-revision-checklist-v1";
const CHECKLIST_EVENT = "ia-revision-checklist-change";

function readChecklistIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const unique = new Set<string>();
    for (const item of parsed) {
      if (typeof item === "string" && item.length > 0) {
        unique.add(item);
      }
    }
    return Array.from(unique);
  } catch {
    return [];
  }
}

function writeChecklistIds(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    const deduped = Array.from(new Set(ids));
    window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(deduped));
    window.dispatchEvent(new CustomEvent(CHECKLIST_EVENT));
  } catch {
    // Ignore storage write errors
  }
}

export function useRevisionChecklist() {
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    setIds(readChecklistIds());

    const sync = () => {
      setIds(readChecklistIds());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === CHECKLIST_STORAGE_KEY) {
        sync();
      }
    };

    window.addEventListener(CHECKLIST_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHECKLIST_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const reviewedIds = useMemo(() => new Set(ids), [ids]);

  const isReviewed = useCallback(
    (resourceId: string) => reviewedIds.has(resourceId),
    [reviewedIds]
  );

  const toggleReviewed = useCallback((resourceId: string) => {
    const current = readChecklistIds();
    const exists = current.includes(resourceId);
    const next = exists
      ? current.filter((id) => id !== resourceId)
      : [...current, resourceId];
    setIds(next);
    writeChecklistIds(next);
  }, []);

  const clearIds = useCallback((targetIds: string[]) => {
    if (targetIds.length === 0) return;
    const removeSet = new Set(targetIds);
    const next = readChecklistIds().filter((id) => !removeSet.has(id));
    setIds(next);
    writeChecklistIds(next);
  }, []);

  return {
    reviewedIds,
    isReviewed,
    toggleReviewed,
    clearIds,
  };
}
