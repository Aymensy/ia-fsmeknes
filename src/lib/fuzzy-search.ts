import Fuse, { type IFuseOptions } from "fuse.js";
import type {
  Module,
  PublicResource,
  ResourceCategory,
  Semester,
} from "./types";

/**
 * Normalizes French text for accent- and case-insensitive search matching.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export interface IndexedResource {
  resource: PublicResource;
  module: Module;
  semester: Semester | null;
  index: number;
  title: string;
  moduleName: string;
  moduleCode: string;
  category: string;
  semesterCode: string;
}

export interface ResourceSearchIndex {
  entries: IndexedResource[];
  fuse: Fuse<IndexedResource>;
}

export interface ResourceSearchFilters {
  semesterId?: string;
  searchAllSemesters?: boolean;
  moduleId?: string;
  category?: "Tous" | ResourceCategory;
}

const FUSE_OPTIONS: IFuseOptions<IndexedResource> = {
  includeScore: true,
  shouldSort: true,
  threshold: 0.3,
  ignoreLocation: true,
  minMatchCharLength: 2,
  fieldNormWeight: 0.25,
  keys: [
    { name: "title", weight: 0.55 },
    { name: "moduleName", weight: 0.2 },
    { name: "moduleCode", weight: 0.1 },
    { name: "category", weight: 0.15 },
    { name: "semesterCode", weight: 0.05 },
  ],
};

/**
 * Builds a pre-normalized in-memory Fuse.js search index for resources.
 */
export function createResourceSearchIndex(
  resources: PublicResource[],
  modulesById: Map<string, Module>,
  semestersById: Map<string, Semester>
): ResourceSearchIndex {
  const entries: IndexedResource[] = [];

  for (let i = 0; i < resources.length; i++) {
    const resource = resources[i];
    const mod = modulesById.get(resource.module_id);
    if (!mod) continue;

    const semester = semestersById.get(mod.semester_id) ?? null;
    entries.push({
      resource,
      module: mod,
      semester,
      index: i,
      title: normalizeSearchText(resource.title),
      moduleName: normalizeSearchText(mod.name),
      moduleCode: normalizeSearchText(mod.code),
      category: normalizeSearchText(resource.category),
      semesterCode: semester ? normalizeSearchText(semester.code) : "",
    });
  }

  return {
    entries,
    fuse: new Fuse(entries, FUSE_OPTIONS),
  };
}

/**
 * Checks whether an indexed resource matches the active semester, module, and category filters.
 */
export function matchesResourceFilters(
  entry: IndexedResource,
  filters: ResourceSearchFilters
): boolean {
  if (
    filters.category &&
    filters.category !== "Tous" &&
    entry.resource.category !== filters.category
  ) {
    return false;
  }
  if (filters.moduleId && entry.resource.module_id !== filters.moduleId) {
    return false;
  }
  if (
    !filters.searchAllSemesters &&
    filters.semesterId &&
    entry.module.semester_id !== filters.semesterId
  ) {
    return false;
  }
  return true;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function scoreSingleCharMatch(
  entry: IndexedResource,
  ch: string,
  allowMidWordSubstring: boolean
): number | null {
  const escaped = escapeRegex(ch);
  const standaloneRe = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`);
  const prefixRe = new RegExp(`(?:^|[^a-z0-9])${escaped}`);
  const isDigit = /^[0-9]$/.test(ch);

  const fields: Array<{ value: string; baseScore: number; isCode: boolean }> = [
    { value: entry.title, baseScore: 0.01, isCode: false },
    { value: entry.moduleCode, baseScore: 0.05, isCode: true },
    { value: entry.moduleName, baseScore: 0.06, isCode: false },
    { value: entry.category, baseScore: 0.1, isCode: false },
    { value: entry.semesterCode, baseScore: 0.15, isCode: true },
  ];

  let bestScore: number | null = null;

  for (const field of fields) {
    if (!field.value) continue;

    let score: number | null = null;
    if (standaloneRe.test(field.value)) {
      score = field.baseScore;
    } else if (prefixRe.test(field.value)) {
      score = field.baseScore + 0.12;
    } else if (
      (allowMidWordSubstring || (isDigit && field.isCode)) &&
      field.value.includes(ch)
    ) {
      score = field.baseScore + 0.3;
    }

    if (score !== null && (bestScore === null || score < bestScore)) {
      bestScore = score;
    }
  }

  return bestScore;
}

/**
 * Searches pre-indexed resources client-side with French accent normalization,
 * single-character substring matching, and multi-token cross-field ranking.
 */
export function searchResources(
  searchIndex: ResourceSearchIndex,
  query: string,
  filters: ResourceSearchFilters = {}
): PublicResource[] {
  const normalizedQuery = normalizeSearchText(query);

  if (normalizedQuery.length === 0) {
    return searchIndex.entries
      .filter((entry) => matchesResourceFilters(entry, filters))
      .map((entry) => entry.resource);
  }

  if (normalizedQuery.length === 1) {
    const matches: Array<{ entry: IndexedResource; score: number }> = [];
    for (const entry of searchIndex.entries) {
      if (!matchesResourceFilters(entry, filters)) continue;
      const score = scoreSingleCharMatch(entry, normalizedQuery, true);
      if (score !== null) {
        matches.push({ entry, score });
      }
    }
    matches.sort((a, b) => a.score - b.score || a.entry.index - b.entry.index);
    return matches.map((m) => m.entry.resource);
  }

  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);

  if (tokens.length === 1) {
    return searchIndex.fuse
      .search(tokens[0])
      .filter((hit) => matchesResourceFilters(hit.item, filters))
      .sort(
        (a, b) =>
          (a.score ?? 1) - (b.score ?? 1) || a.item.index - b.item.index
      )
      .map((hit) => hit.item.resource);
  }

  let candidates: Map<string, { entry: IndexedResource; totalScore: number }> | null =
    null;

  for (const token of tokens) {
    const tokenMatches = new Map<
      string,
      { entry: IndexedResource; score: number }
    >();

    if (token.length >= 2) {
      for (const hit of searchIndex.fuse.search(token)) {
        if (!matchesResourceFilters(hit.item, filters)) continue;
        tokenMatches.set(hit.item.resource.id, {
          entry: hit.item,
          score: hit.score ?? 1,
        });
      }
    } else {
      const pool: Iterable<IndexedResource> = candidates
        ? Array.from(candidates.values(), (c) => c.entry)
        : searchIndex.entries;

      for (const entry of pool) {
        if (!candidates && !matchesResourceFilters(entry, filters)) continue;
        const score = scoreSingleCharMatch(entry, token, false);
        if (score !== null) {
          tokenMatches.set(entry.resource.id, { entry, score });
        }
      }
    }

    if (candidates === null) {
      candidates = new Map();
      for (const [id, match] of tokenMatches) {
        candidates.set(id, { entry: match.entry, totalScore: match.score });
      }
    } else {
      const next = new Map<
        string,
        { entry: IndexedResource; totalScore: number }
      >();
      for (const [id, existing] of candidates) {
        const match = tokenMatches.get(id);
        if (match) {
          next.set(id, {
            entry: existing.entry,
            totalScore: existing.totalScore + match.score,
          });
        }
      }
      candidates = next;
    }

    if (candidates.size === 0) {
      return [];
    }
  }

  if (!candidates) return [];

  return Array.from(candidates.values())
    .sort(
      (a, b) =>
        a.totalScore / tokens.length - b.totalScore / tokens.length ||
        a.entry.index - b.entry.index
    )
    .map((item) => item.entry.resource);
}
