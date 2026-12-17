"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Megaphone,
  Pin,
  X,
  ZoomIn,
} from "lucide-react";
import { AnnouncementReactionsBar } from "@/components/announcements/AnnouncementReactionsBar";
import { BlueprintAudioPlayer } from "@/components/announcements/BlueprintAudioPlayer";
import { PushNotificationToggle } from "@/components/PushNotificationToggle";
import { formatExpiryFr, isAnnouncementExpired } from "@/lib/announcements";
import { formatCasablancaFr } from "@/lib/casablanca-time";
import { getDeviceId } from "@/lib/fingerprint";
import { useOnlineStatus } from "@/lib/use-online-status";
import type {
  Announcement,
  AnnouncementReactionsMap,
  ReactionCounts,
  ReactionType,
  UserReactionsMap,
} from "@/lib/types";

interface AnnouncementsBannerProps {
  initialAnnouncements: Announcement[];
  initialReactionCounts?: AnnouncementReactionsMap;
}

const EMPTY_COUNTS: ReactionCounts = { seen: 0, helpful: 0, heart: 0 };
const SYNC_THROTTLE_MS = 10_000;
const USER_REACTIONS_STORAGE_KEY = "ia_fsm_user_reactions_v1";
const DISMISSED_ANNOUNCEMENTS_KEY = "ia_fsm_dismissed_announcements_v1";
const VALID_REACTION_TYPES = new Set<ReactionType>(["seen", "helpful", "heart"]);

function readDismissedAnnouncementIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(DISMISSED_ANNOUNCEMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed.filter((item): item is string => typeof item === "string")
      )
    );
  } catch {
    return [];
  }
}

function writeDismissedAnnouncementIds(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    if (ids.length === 0) {
      window.localStorage.removeItem(DISMISSED_ANNOUNCEMENTS_KEY);
    } else {
      window.localStorage.setItem(
        DISMISSED_ANNOUNCEMENTS_KEY,
        JSON.stringify(ids)
      );
    }
  } catch {
    // Ignore storage write errors
  }
}

function readSavedUserReactions(): UserReactionsMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(USER_REACTIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: UserReactionsMap = {};
    for (const [id, list] of Object.entries(parsed)) {
      if (!Array.isArray(list)) continue;
      const filtered = list.filter(
        (item): item is ReactionType =>
          typeof item === "string" &&
          VALID_REACTION_TYPES.has(item as ReactionType)
      );
      if (filtered.length > 0) {
        clean[id] = Array.from(new Set(filtered));
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeSavedUserReactions(map: UserReactionsMap): void {
  if (typeof window === "undefined") return;
  try {
    const compact: UserReactionsMap = {};
    for (const [id, list] of Object.entries(map)) {
      if (list.length > 0) {
        compact[id] = list;
      }
    }
    window.localStorage.setItem(
      USER_REACTIONS_STORAGE_KEY,
      JSON.stringify(compact)
    );
  } catch {
    // Ignore storage write errors
  }
}

function areAnnouncementFieldsEqual(a: Announcement, b: Announcement): boolean {
  return (
    a.id === b.id &&
    a.title === b.title &&
    a.content === b.content &&
    a.priority === b.priority &&
    a.is_official === b.is_official &&
    a.expires_at === b.expires_at &&
    a.author_id === b.author_id &&
    a.author_name === b.author_name &&
    a.author_badge === b.author_badge &&
    a.image_url === b.image_url &&
    a.image_storage_path === b.image_storage_path &&
    a.audio_url === b.audio_url &&
    a.audio_storage_path === b.audio_storage_path &&
    a.audio_duration_seconds === b.audio_duration_seconds &&
    a.created_at === b.created_at
  );
}

function mergeAnnouncements(
  prev: Announcement[],
  incoming: Announcement[]
): Announcement[] {
  const prevById = new Map<string, Announcement>();
  for (const item of prev) {
    prevById.set(item.id, item);
  }

  const merged = incoming.map((item) => {
    const existing = prevById.get(item.id);
    if (existing && areAnnouncementFieldsEqual(existing, item)) {
      return existing;
    }
    return item;
  });

  if (
    merged.length === prev.length &&
    merged.every((item, index) => item === prev[index])
  ) {
    return prev;
  }
  return merged;
}

function formatDateFr(iso: string): string {
  // Deterministic (SSR == Safari) to avoid hydration mismatches on iOS
  return formatCasablancaFr(iso) ?? iso.slice(0, 10);
}

export function AnnouncementsBanner({
  initialAnnouncements,
  initialReactionCounts = {},
}: AnnouncementsBannerProps) {
  const [announcements, setAnnouncements] =
    useState<Announcement[]>(initialAnnouncements);
  const [expanded, setExpanded] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    title: string;
  } | null>(null);
  const [reactionCounts, setReactionCounts] =
    useState<AnnouncementReactionsMap>(initialReactionCounts);
  const [userReactions, setUserReactions] = useState<UserReactionsMap>({});
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [playingAudioIds, setPlayingAudioIds] = useState<string[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const isOnline = useOnlineStatus();

  const lastSyncAtRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const queuedForceRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const pendingKeyRef = useRef<string | null>(null);
  const prevInitialCountsRef =
    useRef<AnnouncementReactionsMap>(initialReactionCounts);

  const setAudioPlaying = useCallback((id: string, isPlaying: boolean) => {
    setPlayingAudioIds((prev) => {
      const has = prev.includes(id);
      if (isPlaying && !has) return [...prev, id];
      if (!isPlaying && has) return prev.filter((x) => x !== id);
      return prev;
    });
  }, []);

  useEffect(() => {
    const saved = readSavedUserReactions();
    if (Object.keys(saved).length === 0) return;
    setUserReactions((prev) => {
      let changed = false;
      const next: UserReactionsMap = { ...prev };
      for (const [id, list] of Object.entries(saved)) {
        if (!(id in next) && list.length > 0) {
          next[id] = list;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  useEffect(() => {
    setAnnouncements((prev) => mergeAnnouncements(prev, initialAnnouncements));
  }, [initialAnnouncements]);

  useEffect(() => {
    if (prevInitialCountsRef.current === initialReactionCounts) return;
    prevInitialCountsRef.current = initialReactionCounts;
    const pendingAnnId = pendingKeyRef.current?.split(":")[0] ?? null;
    setReactionCounts((prev) => {
      const next: AnnouncementReactionsMap = { ...initialReactionCounts };
      if (pendingAnnId && prev[pendingAnnId]) {
        next[pendingAnnId] = prev[pendingAnnId];
      }
      return next;
    });
  }, [initialReactionCounts]);

  const syncAnnouncements = useCallback(async (force = false) => {
    if (inFlightRef.current) {
      if (force) queuedForceRef.current = true;
      return;
    }
    const now = Date.now();
    if (!force && now - lastSyncAtRef.current < SYNC_THROTTLE_MS) {
      return;
    }

    inFlightRef.current = true;
    lastSyncAtRef.current = now;
    try {
      const res = await fetch("/api/announcements", { cache: "no-store" });
      if (!res.ok || !mountedRef.current) return;
      const data = (await res.json()) as { announcements?: Announcement[] };
      if (!mountedRef.current || !Array.isArray(data.announcements)) return;
      const next = data.announcements;
      setAnnouncements((prev) => mergeAnnouncements(prev, next));
    } catch {
      // Keep current SSR/cached announcements silently when offline or unreachable
    } finally {
      inFlightRef.current = false;
      if (queuedForceRef.current && mountedRef.current) {
        queuedForceRef.current = false;
        void syncAnnouncements(true);
      }
    }
  }, []);

  const hydrateReactions = useCallback(async () => {
    try {
      const deviceId = await getDeviceId();
      const res = await fetch(
        `/api/announcements/react?device_id=${encodeURIComponent(deviceId)}`,
        { cache: "no-store" }
      );
      if (!res.ok || !mountedRef.current) return;
      const data = (await res.json()) as {
        counts?: AnnouncementReactionsMap;
        userReactions?: UserReactionsMap;
      };
      if (!mountedRef.current) return;
      const pendingAnnId = pendingKeyRef.current?.split(":")[0] ?? null;
      if (data.counts) {
        const serverCounts = data.counts;
        setReactionCounts((prev) => {
          const next: AnnouncementReactionsMap = { ...prev, ...serverCounts };
          if (pendingAnnId && prev[pendingAnnId]) {
            next[pendingAnnId] = prev[pendingAnnId];
          }
          return next;
        });
      }
      if (data.userReactions) {
        const serverUserReactions = data.userReactions;
        setUserReactions((prev) => {
          const next: UserReactionsMap = { ...prev, ...serverUserReactions };
          for (const id of Object.keys(prev)) {
            if (!(id in serverUserReactions) && id !== pendingAnnId) {
              delete next[id];
            }
          }
          if (pendingAnnId && prev[pendingAnnId]) {
            next[pendingAnnId] = prev[pendingAnnId];
          }
          writeSavedUserReactions(next);
          return next;
        });
      }
    } catch {
      // Ignore transient hydration error; SSR counts and local marks remain intact
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void syncAnnouncements(true);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void syncAnnouncements();
      }
    };
    const handleFocus = () => {
      void syncAnnouncements();
    };
    const handlePageShow = () => {
      void syncAnnouncements();
    };
    const handleCustomRefresh = () => {
      setNowMs(Date.now());
      void syncAnnouncements(true);
      void hydrateReactions();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("ia-fsmeknes:refresh", handleCustomRefresh);

    return () => {
      mountedRef.current = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("ia-fsmeknes:refresh", handleCustomRefresh);
    };
  }, [syncAnnouncements, hydrateReactions]);

  const announcementIdsKey = announcements.map((a) => a.id).join(",");

  useEffect(() => {
    if (announcementIdsKey.length > 0) {
      void hydrateReactions();
    }
  }, [announcementIdsKey, hydrateReactions]);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxImage(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxImage]);

  async function handleToggleReaction(
    announcementId: string,
    type: ReactionType
  ) {
    const key = `${announcementId}:${type}`;
    if (pendingKey === key) return;
    if (!navigator.onLine) return;

    const prevCounts = reactionCounts[announcementId] ?? { ...EMPTY_COUNTS };
    const prevUserList = userReactions[announcementId] ?? [];
    const wasActive = prevUserList.includes(type);

    const optimisticCounts: ReactionCounts = {
      ...prevCounts,
      [type]: Math.max(0, (prevCounts[type] ?? 0) + (wasActive ? -1 : 1)),
    };
    const optimisticUserList = wasActive
      ? prevUserList.filter((r) => r !== type)
      : [...prevUserList, type];

    setReactionCounts((prev) => ({
      ...prev,
      [announcementId]: optimisticCounts,
    }));
    setUserReactions((prev) => {
      const next = { ...prev, [announcementId]: optimisticUserList };
      writeSavedUserReactions(next);
      return next;
    });
    pendingKeyRef.current = key;
    setPendingKey(key);

    try {
      const deviceId = await getDeviceId();
      const res = await fetch("/api/announcements/react", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          announcement_id: announcementId,
          device_id: deviceId,
          reaction_type: type,
        }),
      });
      if (!res.ok) {
        throw new Error("Reaction request failed");
      }
      const data = (await res.json()) as {
        active?: boolean;
        counts?: ReactionCounts;
      };
      if (data.counts) {
        setReactionCounts((prev) => ({
          ...prev,
          [announcementId]: data.counts!,
        }));
      }
      if (typeof data.active === "boolean") {
        setUserReactions((prev) => {
          const cur = prev[announcementId] ?? [];
          const updatedList = data.active
            ? cur.includes(type)
              ? cur
              : [...cur, type]
            : cur.filter((r) => r !== type);
          const next = { ...prev, [announcementId]: updatedList };
          writeSavedUserReactions(next);
          return next;
        });
      }
    } catch {
      // Roll back optimistic state on error
      setReactionCounts((prev) => ({ ...prev, [announcementId]: prevCounts }));
      setUserReactions((prev) => {
        const next = { ...prev, [announcementId]: prevUserList };
        writeSavedUserReactions(next);
        return next;
      });
    } finally {
      pendingKeyRef.current = null;
      setPendingKey(null);
    }
  }

  useEffect(() => {
    setDismissedIds(readDismissedAnnouncementIds());
  }, []);

  useEffect(() => {
    if (announcements.length === 0) return;
    const validIds = new Set(announcements.map((a) => a.id));
    setDismissedIds((prev) => {
      if (prev.length === 0) return prev;
      const pruned = prev.filter((id) => validIds.has(id));
      if (pruned.length === prev.length) return prev;
      writeDismissedAnnouncementIds(pruned);
      return pruned;
    });
  }, [announcements]);

  useEffect(() => {
    const refreshNow = () => setNowMs(Date.now());
    const intervalId = window.setInterval(refreshNow, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshNow();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", refreshNow);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", refreshNow);
    };
  }, []);

  function handleDismissAnnouncement(id: string) {
    setDismissedIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      writeDismissedAnnouncementIds(next);
      return next;
    });
  }

  function handleRestoreDismissed() {
    setDismissedIds([]);
    writeDismissedAnnouncementIds([]);
  }

  const activeAnnouncements = announcements.filter(
    (item) =>
      !isAnnouncementExpired(item, nowMs) || playingAudioIds.includes(item.id)
  );

  if (activeAnnouncements.length === 0) {
    return null;
  }

  const visibleFeed = activeAnnouncements.filter(
    (item) =>
      !dismissedIds.includes(item.id) || playingAudioIds.includes(item.id)
  );
  const hiddenCount = activeAnnouncements.length - visibleFeed.length;

  const officialAnnouncements = visibleFeed.filter((item) => item.is_official);
  const regularAnnouncements = visibleFeed.filter((item) => !item.is_official);
  const baseVisible = [
    ...officialAnnouncements,
    ...regularAnnouncements.slice(
      0,
      Math.max(0, 2 - officialAnnouncements.length)
    ),
  ];
  const baseVisibleIds = new Set(baseVisible.map((item) => item.id));
  const visibleAnnouncements = expanded
    ? visibleFeed
    : [
        ...baseVisible,
        ...visibleFeed.filter(
          (item) =>
            !baseVisibleIds.has(item.id) && playingAudioIds.includes(item.id)
        ),
      ];

  return (
    <section aria-label="Annonces officielles" className="mb-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Megaphone className="h-4 w-4 text-blueprint" />
          <h2 className="font-mono text-xs font-bold uppercase tracking-widest text-ink">
            Annonces &amp; Avis de la promo
          </h2>
          <span className="rounded-[2px] border border-blueprint/30 bg-blueprint-tint px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blueprint">
            {visibleFeed.length}
          </span>
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={handleRestoreDismissed}
              className="font-mono text-[11px] font-medium text-blueprint underline decoration-blueprint/40 underline-offset-2 hover:text-blueprint-hover"
            >
              Afficher les annonces masquées ({hiddenCount})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PushNotificationToggle />
          {visibleFeed.length > baseVisible.length && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-[3px] border border-grid-line bg-surface px-2.5 py-1 font-mono text-[11px] font-medium text-blueprint hover:border-blueprint"
            >
              {expanded ? (
                <>
                  Réduire <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Voir tout ({visibleFeed.length}){" "}
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {visibleFeed.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2">
        {visibleAnnouncements.map((item) => {
          const isUrgent = item.priority === "urgent";
          const isOfficial = item.is_official === true;
          const itemCounts = reactionCounts[item.id] ?? EMPTY_COUNTS;
          const itemUserReactions = userReactions[item.id] ?? [];

          return (
            <article
              key={item.id}
              onPlayCapture={() => setAudioPlaying(item.id, true)}
              onPauseCapture={() => setAudioPlaying(item.id, false)}
              onEndedCapture={() => setAudioPlaying(item.id, false)}
              className={`relative flex flex-col justify-between rounded-[3px] border bg-surface p-4 transition-colors ${
                isOfficial ? "md:col-span-2 " : ""
              }${
                isUrgent
                  ? `border-red-500/70 bg-red-50/40 dark:bg-red-950/30${
                      isOfficial
                        ? " ring-1 ring-amber-500/50 dark:ring-amber-400/40"
                        : ""
                    }`
                  : isOfficial
                    ? "border-amber-500/70 bg-amber-50/45 shadow-blueprint-sm dark:border-amber-500/50 dark:bg-amber-950/20"
                    : "border-grid-line hover:border-blueprint/50"
              }`}
            >
              <button
                type="button"
                onClick={() => handleDismissAnnouncement(item.id)}
                aria-label="Masquer cette annonce"
                title="Masquer cette annonce"
                className="absolute right-2.5 top-2.5 inline-flex h-7 w-7 items-center justify-center rounded-[2px] text-slate-meta transition-colors hover:bg-grid-line/40 hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2 pr-8">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isOfficial && (
                      <span className="inline-flex items-center gap-1 rounded-[2px] border border-amber-500/50 bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:border-amber-500/40 dark:bg-amber-900/50 dark:text-amber-200">
                        <Pin className="h-3 w-3" />
                        AVIS OFFICIEL • ÉPINGLÉ
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-[2px] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                        isUrgent
                          ? "bg-red-600 text-white"
                          : "bg-blueprint-tint text-blueprint"
                      }`}
                    >
                      {isUrgent && <AlertTriangle className="h-3 w-3" />}
                      {isUrgent ? "URGENT" : "INFO"}
                    </span>
                    {(item.author_name || item.author_badge) && (
                      <span className="inline-flex items-center gap-1 rounded-[2px] border border-blueprint/30 bg-blueprint-tint/70 px-2 py-0.5 font-mono text-[10px] font-medium text-blueprint">
                        {item.author_name && (
                          <strong className="font-bold">{item.author_name}</strong>
                        )}
                        {item.author_name && item.author_badge && (
                          <span aria-hidden="true">•</span>
                        )}
                        {item.author_badge && <span>{item.author_badge}</span>}
                      </span>
                    )}
                  </div>
                  <time className="font-mono text-[11px] text-slate-meta">
                    {formatDateFr(item.created_at)}
                  </time>
                </div>

                <h3 className="font-mono text-[13px] font-semibold text-ink">
                  {item.title}
                </h3>
                <p className="mt-1 whitespace-pre-line font-serif text-[14px] leading-relaxed text-slate-body">
                  {item.content}
                </p>

                {item.image_url && (
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({
                        url: item.image_url!,
                        title: item.title,
                      })
                    }
                    className="group relative mt-3 block w-full overflow-hidden rounded-[3px] border border-grid-line bg-paper text-left transition-colors hover:border-blueprint"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.image_url}
                      alt={`Pièce jointe : ${item.title}`}
                      className="max-h-52 w-full object-cover object-center"
                    />
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-[2px] border border-blueprint/40 bg-surface/95 px-2 py-1 font-mono text-[10px] font-semibold text-blueprint shadow-sm">
                      <ZoomIn className="h-3 w-3" />
                      Agrandir
                    </span>
                  </button>
                )}

                {item.audio_url && (
                  <div className="mt-3">
                    <BlueprintAudioPlayer
                      key={item.id}
                      src={item.audio_url}
                      label="Explication vocale"
                      initialDurationSeconds={item.audio_duration_seconds}
                    />
                  </div>
                )}
              </div>

              <div>
                {item.expires_at && (
                  <p
                    suppressHydrationWarning
                    className="mt-2.5 flex items-center gap-1 font-mono text-[10px] text-slate-meta"
                  >
                    <Clock className="h-3 w-3 shrink-0" />
                    <span>
                      Visible jusqu&apos;au {formatExpiryFr(item.expires_at)}
                    </span>
                  </p>
                )}

                <AnnouncementReactionsBar
                  announcementId={item.id}
                  counts={itemCounts}
                  userReactions={itemUserReactions}
                  pendingKey={pendingKey}
                  onToggle={handleToggleReaction}
                  disabled={!isOnline}
                />
              </div>
            </article>
          );
        })}
        </div>
      )}

      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.title}
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-blueprint relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[4px] p-3"
          >
            <div className="mb-2 flex items-center justify-between gap-3 border-b border-grid-line pb-2">
              <p className="truncate font-mono text-xs font-bold text-ink">
                {lightboxImage.title}
              </p>
              <div className="flex shrink-0 items-center gap-1.5">
                <a
                  href={lightboxImage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1 rounded-[2px] border border-grid-line bg-surface px-2.5 font-mono text-[11px] font-medium text-blueprint hover:border-blueprint"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Ouvrir
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  aria-label="Fermer l'aperçu"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[2px] border border-grid-line bg-surface text-ink hover:border-blueprint hover:text-blueprint"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-auto bg-paper p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
