"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  LogOut,
  Pencil,
  Pin,
  Shield,
  Trash2,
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
  hasAnyAdminPanelPermission,
} from "@/lib/permissions";
import { createClient } from "@/lib/supabase/client";
import type { Announcement, UserProfile } from "@/lib/types";

interface DelegateAnnouncementsClientProps {
  currentProfile: UserProfile;
  initialAnnouncements: Announcement[];
}

export function DelegateAnnouncementsClient({
  currentProfile,
  initialAnnouncements,
}: DelegateAnnouncementsClientProps) {
  const router = useRouter();
  const [announcements, setAnnouncements] =
    useState<Announcement[]>(initialAnnouncements);

  useEffect(() => {
    setAnnouncements(initialAnnouncements);
  }, [initialAnnouncements]);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canPost = can(currentProfile, "can_post_announcements");
  const showAdminLink = hasAnyAdminPanelPermission(currentProfile);

  function canDeleteAnnouncement(ann: Announcement): boolean {
    if (ann.is_official) {
      return canManageOfficialAnnouncement(currentProfile, ann.author_id);
    }
    if (can(currentProfile, "can_delete_any_announcement")) return true;
    return (
      ann.author_id === currentProfile.id &&
      can(currentProfile, "can_delete_own_announcements")
    );
  }

  function handleCreated(
    announcement: Announcement,
    pushStats?: { configured: boolean; sent: number; failed: number; pruned: number }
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
    setStatusMsg(`Annonce publiée.${pushInfo}`);
    router.refresh();
  }

  function handleUpdated(updated: Announcement) {
    setErrorMsg(null);
    setAnnouncements((prev) =>
      sortAnnouncements(prev.map((a) => (a.id === updated.id ? updated : a)))
    );
    setEditingId(null);
    setStatusMsg("Annonce mise à jour.");
    router.refresh();
  }

  async function handleDelete(id: string) {
    setStatusMsg(null);
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/announcements?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setAnnouncements((prev) => prev.filter((a) => a.id !== id));
        setStatusMsg("Annonce supprimée.");
        router.refresh();
      } else {
        const data = (await res.json()) as { error?: string };
        setErrorMsg(data.error ?? "Permission insuffisante pour supprimer.");
      }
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
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-9 w-9 sm:h-10 sm:w-10" />
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-blueprint">
                [ ESPACE {currentProfile.role.toUpperCase()} • {currentProfile.email} ]
              </span>
              <h1 className="font-pixel text-xl font-bold uppercase text-ink">
                Gestion des Annonces
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle compact />
            {showAdminLink && (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint-tint px-3 py-1.5 font-mono text-xs font-semibold text-blueprint hover:bg-blueprint hover:text-white"
              >
                <Shield className="h-3.5 w-3.5" />
                Console Modération
              </Link>
            )}
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-[3px] border border-grid-line bg-paper px-3 py-1.5 font-mono text-xs text-ink hover:border-blueprint"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Portail
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-[3px] border border-grid-line bg-surface px-3 py-1.5 font-mono text-xs text-red-600 dark:text-red-400"
            >
              <LogOut className="h-3.5 w-3.5" />
              Déconnexion
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-12">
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
          {canPost ? (
            <AnnouncementComposerForm disabled={busy} onCreated={handleCreated} />
          ) : (
            <div className="rounded-[4px] border border-grid-line bg-surface p-5 font-mono text-xs text-slate-body">
              La permission de publier des annonces n&apos;est pas activée sur ce compte délégué.
            </div>
          )}
        </div>

        <div className="space-y-3 lg:col-span-7">
          {announcements.map((ann) => {
            const isEditing = editingId === ann.id;
            const editable = canEditAnnouncement(currentProfile, ann);
            const deletable = canDeleteAnnouncement(ann);
            const expired = isAnnouncementExpired(ann);

            return (
              <div
                key={ann.id}
                className={`flex items-start justify-between gap-3 rounded-[3px] border bg-surface p-4 ${
                  ann.is_official
                    ? "border-amber-500/60 dark:border-amber-500/40"
                    : "border-grid-line"
                } ${expired ? "opacity-75" : ""}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ann.is_official && (
                      <span className="inline-flex items-center gap-1 rounded-[2px] border border-amber-500/50 bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:border-amber-500/40 dark:bg-amber-900/50 dark:text-amber-200">
                        <Pin className="h-3 w-3" />
                        AVIS OFFICIEL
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
                          <strong className="font-bold">{ann.author_name}</strong>
                        )}
                        {ann.author_name && ann.author_badge && (
                          <span aria-hidden="true">•</span>
                        )}
                        {ann.author_badge && <span>{ann.author_badge}</span>}
                      </span>
                    )}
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
                      <h2 className="mt-1.5 font-mono text-xs font-bold text-ink">
                        {ann.title}
                      </h2>
                      <p className="mt-1 whitespace-pre-line font-serif text-sm text-slate-body">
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
                        className="max-h-40 w-full object-contain"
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
                        onClick={() => setEditingId(ann.id)}
                        className="rounded-[2px] p-1 text-blueprint hover:bg-blueprint-tint"
                        title="Modifier"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                    {deletable && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(ann.id)}
                        className="rounded-[2px] p-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                        title="Supprimer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
