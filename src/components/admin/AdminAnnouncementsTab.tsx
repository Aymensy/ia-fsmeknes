"use client";

import React, { useState } from "react";
import { AlertTriangle, Pencil, Pin, Trash2 } from "lucide-react";
import { AnnouncementComposerForm } from "@/components/announcements/AnnouncementComposerForm";
import { AnnouncementEditForm } from "@/components/announcements/AnnouncementEditForm";
import { AnnouncementExpiryBadge } from "@/components/announcements/AnnouncementExpiryBadge";
import { BlueprintAudioPlayer } from "@/components/announcements/BlueprintAudioPlayer";
import { isAnnouncementExpired } from "@/lib/announcements";
import {
  can,
  canEditAnnouncement,
  canManageOfficialAnnouncement,
  isDeveloper,
} from "@/lib/permissions";
import type { Announcement, UserProfile } from "@/lib/types";

interface AdminAnnouncementsTabProps {
  currentProfile: UserProfile;
  announcements: Announcement[];
  busy: boolean;
  onAnnouncementCreated: (
    announcement: Announcement,
    pushStats?: { configured: boolean; sent: number; failed: number; pruned: number }
  ) => void;
  onAnnouncementUpdated: (announcement: Announcement) => void;
  onDeleteAnnouncement: (id: string) => void;
}

export function AdminAnnouncementsTab({
  currentProfile,
  announcements,
  busy,
  onAnnouncementCreated,
  onAnnouncementUpdated,
  onDeleteAnnouncement,
}: AdminAnnouncementsTabProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const canPost = can(currentProfile, "can_post_announcements");
  const allowOfficialToggle = isDeveloper(currentProfile);

  function canDelete(ann: Announcement): boolean {
    if (ann.is_official) {
      return canManageOfficialAnnouncement(currentProfile, ann.author_id);
    }
    if (can(currentProfile, "can_delete_any_announcement")) return true;
    return (
      ann.author_id === currentProfile.id &&
      can(currentProfile, "can_delete_own_announcements")
    );
  }

  return (
    <section className="grid gap-6 lg:grid-cols-12">
      <div className="lg:col-span-5">
        {canPost ? (
          <AnnouncementComposerForm
            disabled={busy}
            allowOfficialToggle={allowOfficialToggle}
            onCreated={onAnnouncementCreated}
          />
        ) : (
          <div className="rounded-[4px] border border-grid-line bg-surface p-5 font-mono text-xs text-slate-body">
            La permission de publier des annonces n&apos;est pas activée sur ce compte.
          </div>
        )}
      </div>

      <div className="space-y-3 lg:col-span-7">
        {announcements.map((ann) => {
          const isEditing = editingId === ann.id;
          const editable = canEditAnnouncement(currentProfile, ann);
          const deletable = canDelete(ann);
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
                    onSaved={(updated) => {
                      onAnnouncementUpdated(updated);
                      setEditingId(null);
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <>
                    <h3 className="mt-1.5 font-mono text-xs font-bold text-ink">
                      {ann.title}
                    </h3>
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
                      onClick={() => onDeleteAnnouncement(ann.id)}
                      className="rounded-[2px] p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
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
    </section>
  );
}
