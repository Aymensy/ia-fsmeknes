"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  LogOut,
  Pencil,
  Pin,
  Shield,
  Trash2,
  X,
} from "lucide-react";
import { AnnouncementComposerForm } from "@/components/announcements/AnnouncementComposerForm";
import { AnnouncementEditForm } from "@/components/announcements/AnnouncementEditForm";
import { AnnouncementExpiryBadge } from "@/components/announcements/AnnouncementExpiryBadge";
import { BlueprintAudioPlayer } from "@/components/announcements/BlueprintAudioPlayer";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { isAnnouncementExpired, sortAnnouncements } from "@/lib/announcements";
import {
  can,
  canEditAnnouncement,
  canManageOfficialAnnouncement,
  isDeveloper,
} from "@/lib/permissions";
import { createClient } from "@/lib/supabase/client";
import type { Announcement, UserProfile } from "@/lib/types";

interface ChefPortalClientProps {
  currentProfile: UserProfile;
  initialAnnouncements: Announcement[];
}

const CHEF_INFO_DISMISS_KEY = "ia_fsm_chef_info_banner_dismissed_v1";

function formatDateFr(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Africa/Casablanca",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

export function ChefPortalClient({
  currentProfile,
  initialAnnouncements,
}: ChefPortalClientProps) {
  const router = useRouter();
  const [announcements, setAnnouncements] = useState<Announcement[]>(() =>
    sortAnnouncements(initialAnnouncements)
  );
  const [filterMode, setFilterMode] = useState<"official" | "all">("official");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showInfoNote, setShowInfoNote] = useState(false);

  useEffect(() => {
    setAnnouncements(sortAnnouncements(initialAnnouncements));
  }, [initialAnnouncements]);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(CHEF_INFO_DISMISS_KEY) !== "1") {
        setShowInfoNote(true);
      }
    } catch {
      setShowInfoNote(true);
    }
  }, []);

  function handleDismissInfoNote() {
    setShowInfoNote(false);
    try {
      window.localStorage.setItem(CHEF_INFO_DISMISS_KEY, "1");
    } catch {
      // Ignore storage write errors
    }
  }

  const officialCount = announcements.filter((a) => a.is_official).length;
  const displayedAnnouncements =
    filterMode === "official"
      ? announcements.filter((a) => a.is_official)
      : announcements;

  const isDev = isDeveloper(currentProfile);
  const identityName =
    currentProfile.display_name?.trim() || currentProfile.email;
  const identityBadge =
    currentProfile.custom_title?.trim() || "Chef de Département";

  function canDeleteAnnouncement(ann: Announcement): boolean {
    if (ann.is_official) {
      return canManageOfficialAnnouncement(currentProfile, ann.author_id);
    }
    return (
      can(currentProfile, "can_delete_any_announcement") ||
      (ann.author_id === currentProfile.id &&
        can(currentProfile, "can_delete_own_announcements"))
    );
  }

  function handleCreated(
    announcement: Announcement,
    pushStats?: {
      configured: boolean;
      sent: number;
      failed: number;
      pruned: number;
    }
  ) {
    setErrorMsg(null);
    setAnnouncements((prev) =>
      sortAnnouncements([
        announcement,
        ...prev.filter((a) => a.id !== announcement.id),
      ])
    );
    const pushInfo =
      pushStats?.configured && pushStats.sent > 0
        ? ` Notification envoyée à ${pushStats.sent} appareil(s).`
        : "";
    setStatusMsg(
      `Avis officiel publié et épinglé en tête du portail.${pushInfo}`
    );
    router.refresh();
  }

  function handleUpdated(updated: Announcement) {
    setErrorMsg(null);
    setAnnouncements((prev) =>
      sortAnnouncements(prev.map((a) => (a.id === updated.id ? updated : a)))
    );
    setEditingId(null);
    setStatusMsg("Avis mis à jour.");
    router.refresh();
  }

  async function handleDelete(ann: Announcement) {
    if (
      !confirm(
        `Supprimer définitivement cet ${
          ann.is_official ? "avis officiel" : "article"
        } ?`
      )
    ) {
      return;
    }
    setStatusMsg(null);
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/announcements?id=${encodeURIComponent(ann.id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setAnnouncements((prev) => prev.filter((a) => a.id !== ann.id));
        if (editingId === ann.id) setEditingId(null);
        setStatusMsg("Avis supprimé.");
        router.refresh();
      } else {
        const data = (await res.json()) as { error?: string };
        setErrorMsg(data.error ?? "Permission insuffisante pour supprimer.");
      }
    } catch {
      setErrorMsg("Erreur réseau lors de la suppression.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <div className="flex-1 bg-paper text-ink">
      <header className="border-b border-grid-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-9 w-9 sm:h-10 sm:w-10" />
            <div>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-amber-700 dark:text-amber-300">
                <Building2 className="h-3.5 w-3.5" />
                [ ESPACE CHEF DE DÉPARTEMENT • FS MEKNÈS ]
              </span>
              <h1 className="font-pixel text-xl font-bold uppercase text-ink">
                Avis Officiels du Département
              </h1>
              <p className="mt-0.5 font-mono text-[11px] text-slate-body">
                {identityName} • {identityBadge} • Épinglés automatiquement en
                tête du portail
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle compact />
            {isDev && (
              <Link
                href="/admin"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint-tint px-3 py-1.5 font-mono text-xs font-semibold text-blueprint transition-colors hover:bg-blueprint hover:text-white"
              >
                <Shield className="h-3.5 w-3.5" />
                Console Admin
              </Link>
            )}
            <Link
              href="/?public=1"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-grid-line bg-paper px-3 py-1.5 font-mono text-xs text-ink hover:border-blueprint hover:text-blueprint"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Portail public
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-grid-line bg-surface px-3 py-1.5 font-mono text-xs text-red-600 hover:border-red-500 dark:text-red-400"
            >
              <LogOut className="h-3.5 w-3.5" />
              Déconnexion
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:px-8">
        <div className="space-y-3 lg:col-span-5">
          {statusMsg && (
            <div className="rounded-[3px] border border-emerald-400 bg-emerald-50 px-3 py-2 font-mono text-xs text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-[3px] border border-red-400 bg-red-50 px-3 py-2 font-mono text-xs text-red-700 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200">
              {errorMsg}
            </div>
          )}

          {showInfoNote && (
            <div className="relative rounded-[4px] border border-amber-500/40 bg-amber-50/60 p-3.5 pr-9 font-mono text-[11px] leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-200">
              <button
                type="button"
                onClick={handleDismissInfoNote}
                aria-label="Masquer ce message"
                className="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-[2px] text-amber-800 hover:bg-amber-200/60 dark:text-amber-200 dark:hover:bg-amber-800/40"
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider">
                <Pin className="h-3.5 w-3.5" />
                Diffusion Officielle &amp; Épinglage Prioritaire
              </div>
              <p className="mt-1 text-slate-body dark:text-amber-100/80">
                Chaque communiqué publié depuis cet espace est automatiquement
                épinglé en haut du fil étudiant avec le badge{" "}
                <strong>AVIS OFFICIEL</strong> et notifié par alerte push aux
                étudiants abonnés.
              </p>
            </div>
          )}

          <AnnouncementComposerForm
            disabled={busy}
            lockOfficial
            onCreated={handleCreated}
          />
        </div>

        <div className="space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-grid-line bg-surface px-4 py-2.5">
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
              Tableau de diffusion
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilterMode("official")}
                className={`rounded-[3px] border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  filterMode === "official"
                    ? "border-amber-500 bg-amber-100 text-amber-900 dark:border-amber-500/60 dark:bg-amber-900/50 dark:text-amber-200"
                    : "border-grid-line bg-paper text-slate-body hover:border-blueprint/50"
                }`}
              >
                Avis officiels ({officialCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className={`rounded-[3px] border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  filterMode === "all"
                    ? "border-blueprint bg-blueprint text-white"
                    : "border-grid-line bg-paper text-slate-body hover:border-blueprint/50"
                }`}
              >
                Toutes les annonces ({announcements.length})
              </button>
            </div>
          </div>

          {displayedAnnouncements.length === 0 ? (
            <div className="rounded-[4px] border border-grid-line bg-surface p-6 text-center font-mono text-xs text-slate-body">
              Aucun avis officiel publié pour le moment. Utilisez le formulaire
              à gauche pour publier un communiqué épinglé.
            </div>
          ) : (
            displayedAnnouncements.map((ann) => {
              const isEditing = editingId === ann.id;
              const editable = canEditAnnouncement(currentProfile, ann);
              const deletable = canDeleteAnnouncement(ann);
              const expired = isAnnouncementExpired(ann);

              return (
                <article
                  key={ann.id}
                  className={`rounded-[3px] border bg-surface p-4 ${
                    ann.is_official
                      ? "border-amber-500/60 shadow-blueprint-sm dark:border-amber-500/40"
                      : "border-grid-line"
                  } ${expired ? "opacity-75" : ""}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ann.is_official && (
                          <span className="inline-flex items-center gap-1 rounded-[2px] border border-amber-500/50 bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:border-amber-500/40 dark:bg-amber-900/50 dark:text-amber-200">
                            <Pin className="h-3 w-3" />
                            AVIS OFFICIEL • ÉPINGLÉ
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 rounded-[2px] px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            ann.priority === "urgent"
                              ? "bg-red-600 text-white"
                              : "bg-blueprint-tint text-blueprint"
                          }`}
                        >
                          {ann.priority === "urgent" && (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {ann.priority}
                        </span>
                        <AnnouncementExpiryBadge expiresAt={ann.expires_at} />
                        {(ann.author_name || ann.author_badge) && (
                          <span className="inline-flex items-center gap-1 rounded-[2px] border border-blueprint/30 bg-blueprint-tint/70 px-2 py-0.5 font-mono text-[10px] font-medium text-blueprint">
                            {ann.author_name && (
                              <strong className="font-bold">
                                {ann.author_name}
                              </strong>
                            )}
                            {ann.author_name && ann.author_badge && (
                              <span aria-hidden="true">•</span>
                            )}
                            {ann.author_badge && <span>{ann.author_badge}</span>}
                          </span>
                        )}
                        <time className="font-mono text-[10px] text-slate-meta">
                          {formatDateFr(ann.created_at)}
                        </time>
                      </div>

                      {isEditing ? (
                        <AnnouncementEditForm
                          announcement={ann}
                          currentProfile={currentProfile}
                          disabled={busy}
                          onSaved={handleUpdated}
                          onCancel={() => setEditingId(null)}
                        />
                      ) : (
                        <>
                          <h2 className="mt-2 font-mono text-xs font-bold text-ink">
                            {ann.title}
                          </h2>
                          <p className="mt-1 whitespace-pre-line font-serif text-sm leading-relaxed text-slate-body">
                            {ann.content}
                          </p>
                        </>
                      )}

                      {ann.image_url && (
                        <div className="mt-2.5 overflow-hidden rounded-[3px] border border-grid-line bg-paper">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={ann.image_url}
                            alt={ann.title}
                            className="max-h-48 w-full object-contain"
                          />
                        </div>
                      )}

                      {ann.audio_url && (
                        <div className="mt-2.5">
                          <BlueprintAudioPlayer
                            src={ann.audio_url}
                            label="Audio joint"
                            initialDurationSeconds={ann.audio_duration_seconds}
                          />
                        </div>
                      )}
                    </div>

                    {(editable || deletable) && !isEditing && (
                      <div className="flex shrink-0 items-center gap-1">
                        {editable && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setErrorMsg(null);
                              setStatusMsg(null);
                              setEditingId(ann.id);
                            }}
                            className="rounded-[2px] p-1.5 text-blueprint hover:bg-blueprint-tint"
                            title="Modifier"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        {deletable && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDelete(ann)}
                            className="rounded-[2px] p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                            title="Supprimer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </main>
    </div>
  );
}
