"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnnouncementsBanner } from "@/components/AnnouncementsBanner";
import { ExamCountdownBanner } from "@/components/ExamCountdownBanner";
import { ModuleDetailModal } from "@/components/ModuleDetailModal";
import { PdfPreviewModal } from "@/components/PdfPreviewModal";
import { UploadModal } from "@/components/UploadModal";
import { WelcomeCharterModal } from "@/components/WelcomeCharterModal";
import { HubHeader, HubHero } from "@/components/hub/HubHeaderHero";
import { ModuleGrid } from "@/components/hub/ModuleGrid";
import { OfflineLibraryPanel } from "@/components/hub/OfflineLibraryPanel";
import { ResourceSearchPanel } from "@/components/hub/ResourceSearchPanel";
import { OfflineModeDrawer } from "@/components/offline/OfflineModeDrawer";
import { OfflineTour } from "@/components/offline/OfflineTour";
import { OfflineStatusBar } from "@/components/offline/OfflineStatusBar";
import {
  type CatalogData,
  loadCatalogSnapshot,
  saveCatalogSnapshot,
  shouldPreferSnapshot,
} from "@/lib/catalog-snapshot";
import {
  createResourceSearchIndex,
  normalizeSearchText,
  searchResources,
} from "@/lib/fuzzy-search";
import { setBugClientContext } from "@/lib/bug-reporter-client";
import type { OfflineBatchItem } from "@/lib/offline-pdfs";
import { useOnlineStatus } from "@/lib/use-online-status";
import type {
  Announcement,
  AnnouncementReactionsMap,
  Module,
  PublicResource,
  ResourceCategory,
  Semester,
  SiteCountdown,
} from "@/lib/types";

interface ResourceHubProps {
  semesters: Semester[];
  modules: Module[];
  initialResources: PublicResource[];
  announcements: Announcement[];
  initialReactionCounts?: AnnouncementReactionsMap;
  initialCountdown?: SiteCountdown | null;
  /** ISO time the server rendered this data (used to compare with the offline snapshot). */
  generatedAt?: string;
}

const EMPTY_REACTIONS: AnnouncementReactionsMap = {};
const REFRESH_EVENT = "ia-fsmeknes:refresh";

export function ResourceHub({
  semesters: propSemesters,
  modules: propModules,
  initialResources,
  announcements: propAnnouncements,
  initialReactionCounts = EMPTY_REACTIONS,
  initialCountdown = null,
  generatedAt = "",
}: ResourceHubProps) {
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // ---------------------------------------------------------------------
  // Catalog: server props, with a localStorage snapshot fallback so the hub
  // (search, filters, announcements, countdown) works 100% offline.
  // ---------------------------------------------------------------------
  const propsCatalog = useMemo<CatalogData>(
    () => ({
      semesters: propSemesters,
      modules: propModules,
      resources: initialResources,
      announcements: propAnnouncements,
      reactionCounts: initialReactionCounts,
      countdown: initialCountdown,
    }),
    [
      propSemesters,
      propModules,
      initialResources,
      propAnnouncements,
      initialReactionCounts,
      initialCountdown,
    ]
  );

  const [catalog, setCatalog] = useState<CatalogData>(propsCatalog);

  useEffect(() => {
    const snapshot = loadCatalogSnapshot();
    if (snapshot && shouldPreferSnapshot(propsCatalog, generatedAt, snapshot)) {
      setCatalog(snapshot);
      return;
    }
    setCatalog(propsCatalog);
    if (generatedAt) saveCatalogSnapshot(propsCatalog, generatedAt);
  }, [propsCatalog, generatedAt]);

  const { semesters, modules, announcements } = catalog;

  const activeSemesters = useMemo(
    () => semesters.filter((s) => s.is_active),
    [semesters]
  );

  const defaultSemester = useMemo(() => {
    const s1 = activeSemesters.find((s) => s.code === "S1");
    return s1?.id ?? activeSemesters[0]?.id ?? semesters[0]?.id ?? "";
  }, [activeSemesters, semesters]);

  const [selectedSemesterId, setSelectedSemesterId] =
    useState<string>(defaultSemester);

  useEffect(() => {
    if (
      defaultSemester &&
      !semesters.some((s) => s.id === selectedSemesterId)
    ) {
      setSelectedSemesterId(defaultSemester);
    }
  }, [semesters, selectedSemesterId, defaultSemester]);

  const [resources, setResources] = useState<PublicResource[]>(
    catalog.resources
  );

  useEffect(() => {
    setResources(catalog.resources);
  }, [catalog.resources]);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchCategory, setSearchCategory] = useState<
    "Tous" | ResourceCategory
  >("Tous");
  const [searchAllSemesters, setSearchAllSemesters] = useState(false);

  const [openModuleId, setOpenModuleId] = useState<string | null>(null);
  const [previewResource, setPreviewResource] =
    useState<PublicResource | null>(null);
  const [offlineDrawerOpen, setOfflineDrawerOpen] = useState(false);
  const [tourReplay, setTourReplay] = useState(0);

  const [uploadState, setUploadState] = useState<{
    open: boolean;
    moduleId?: string;
    category?: ResourceCategory;
  }>({ open: false });

  const requestUpload = useCallback(
    (moduleId?: string, category?: ResourceCategory) => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      setUploadState({ open: true, moduleId, category });
    },
    []
  );

  // Close the upload modal if the connection drops while it is open
  useEffect(() => {
    if (!isOnline) setUploadState((s) => (s.open ? { open: false } : s));
  }, [isOnline]);

  const handleReconnect = useCallback(() => {
    // Silent background refresh of the catalog + live widgets
    window.dispatchEvent(new Event(REFRESH_EVENT));
    router.refresh();
  }, [router]);

  const currentSemester = useMemo(
    () => semesters.find((s) => s.id === selectedSemesterId),
    [semesters, selectedSemesterId]
  );

  const modulesById = useMemo(() => {
    const map = new Map<string, Module>();
    for (const m of modules) map.set(m.id, m);
    return map;
  }, [modules]);

  const semestersById = useMemo(() => {
    const map = new Map<string, Semester>();
    for (const s of semesters) map.set(s.id, s);
    return map;
  }, [semesters]);

  const currentModules = useMemo(
    () =>
      modules
        .filter((m) => m.semester_id === selectedSemesterId)
        .sort((a, b) => a.display_order - b.display_order),
    [modules, selectedSemesterId]
  );

  const semesterOfflineItems = useMemo<OfflineBatchItem[]>(() => {
    const semCode = currentSemester?.code ?? "";
    const byModule = new Map(currentModules.map((m) => [m.id, m]));
    const items: OfflineBatchItem[] = [];
    for (const resource of resources) {
      const mod = byModule.get(resource.module_id);
      if (!mod) continue;
      items.push({
        resource,
        context: { moduleName: mod.name, semesterCode: semCode },
      });
    }
    return items;
  }, [resources, currentModules, currentSemester?.code]);

  const openModule = openModuleId ? modulesById.get(openModuleId) ?? null : null;

  const previewModule = previewResource
    ? modulesById.get(previewResource.module_id)
    : undefined;
  const previewSemesterCode = previewModule
    ? semestersById.get(previewModule.semester_id)?.code
    : undefined;

  useEffect(() => {
    setBugClientContext({
      semester: currentSemester?.code ?? null,
      module_code: openModule?.code ?? null,
      module_name: openModule?.name ?? null,
      resource_id: previewResource?.id ?? null,
      resource_title: previewResource?.title ?? null,
    });
    return () => {
      setBugClientContext({});
    };
  }, [
    currentSemester?.code,
    openModule?.code,
    openModule?.name,
    previewResource?.id,
    previewResource?.title,
  ]);
  const isSearchActive =
    normalizeSearchText(searchQuery).length > 0 || searchCategory !== "Tous";

  const resourceSearchIndex = useMemo(
    () => createResourceSearchIndex(resources, modulesById, semestersById),
    [resources, modulesById, semestersById]
  );

  const instantSearchResults = useMemo(() => {
    if (!isSearchActive) return [];
    return searchResources(resourceSearchIndex, searchQuery, {
      semesterId: selectedSemesterId,
      searchAllSemesters,
      category: searchCategory,
    });
  }, [
    isSearchActive,
    resourceSearchIndex,
    searchQuery,
    selectedSemesterId,
    searchAllSemesters,
    searchCategory,
  ]);

  function handleUploaded(newResource: PublicResource) {
    setResources((prev) => [newResource, ...prev]);
  }

  return (
    <div className="flex-1 bg-paper text-ink">
      <HubHeader
        semesters={semesters}
        activeSemesters={activeSemesters}
        selectedSemesterId={selectedSemesterId}
        onSelectSemester={setSelectedSemesterId}
        onRequestUpload={() => requestUpload()}
        onOpenOfflineMode={() => setOfflineDrawerOpen(true)}
        isOnline={isOnline}
      />

      <main className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        <OfflineStatusBar onReconnect={handleReconnect} />

        <div className="dither-divider mb-8" />

        <HubHero
          currentSemester={currentSemester}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          searchCategory={searchCategory}
          onSearchCategoryChange={setSearchCategory}
          searchAllSemesters={searchAllSemesters}
          onSearchAllSemestersChange={setSearchAllSemesters}
        />

        <ResourceSearchPanel
          isSearchActive={isSearchActive}
          results={instantSearchResults}
          modulesById={modulesById}
          semestersById={semestersById}
          onReset={() => {
            setSearchQuery("");
            setSearchCategory("Tous");
          }}
          onSelectResource={(res) => setPreviewResource(res)}
        />

        <ExamCountdownBanner initialCountdown={catalog.countdown ?? null} />

        <AnnouncementsBanner
          initialAnnouncements={announcements}
          initialReactionCounts={catalog.reactionCounts}
        />
        <div className="dither-divider mb-8" />

        <OfflineLibraryPanel
          onPreviewResource={(res) => setPreviewResource(res)}
        />

        <ModuleGrid
          currentSemester={currentSemester}
          modules={currentModules}
          resources={resources}
          onOpenModule={(id) => setOpenModuleId(id)}
          onRequestUpload={() => requestUpload()}
        />
      </main>

      {isMounted && (
        <>
          <WelcomeCharterModal />
          <ModuleDetailModal
            moduleItem={openModule}
            semesterCode={currentSemester?.code ?? ""}
            resources={resources}
            onClose={() => setOpenModuleId(null)}
            onPreviewResource={(res) => setPreviewResource(res)}
            onRequestUpload={(moduleId, category) => {
              if (!navigator.onLine) return;
              setOpenModuleId(null);
              requestUpload(moduleId, category);
            }}
          />
          <PdfPreviewModal
            resource={previewResource}
            moduleName={previewModule?.name}
            semesterCode={previewSemesterCode}
            onClose={() => setPreviewResource(null)}
          />
          <OfflineModeDrawer
            open={offlineDrawerOpen}
            onClose={() => setOfflineDrawerOpen(false)}
            onReplayTour={() => {
              setOfflineDrawerOpen(false);
              setTourReplay((n) => n + 1);
            }}
            semester={currentSemester}
            semesterItems={semesterOfflineItems}
          />
          <OfflineTour
            drawerOpen={offlineDrawerOpen}
            onOpenDrawer={() => setOfflineDrawerOpen(true)}
            replayToken={tourReplay}
          />
          <UploadModal
            isOpen={uploadState.open}
            onClose={() => setUploadState({ open: false })}
            semesters={semesters}
            modules={modules}
            initialSemesterId={selectedSemesterId}
            initialModuleId={uploadState.moduleId}
            initialCategory={uploadState.category}
            onUploaded={handleUploaded}
          />
        </>
      )}
    </div>
  );
}
