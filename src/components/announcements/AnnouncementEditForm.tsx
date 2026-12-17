"use client";

import React, { useState } from "react";
import { Check, Loader2, Pin, X } from "lucide-react";
import { ExpirySelect } from "@/components/announcements/ExpirySelect";
import { type ExpiryPreset, resolveExpiry } from "@/lib/announcements";
import { isDeveloper } from "@/lib/permissions";
import type {
  Announcement,
  AnnouncementPriority,
  UserProfile,
} from "@/lib/types";

interface AnnouncementEditFormProps {
  announcement: Announcement;
  currentProfile: UserProfile;
  onSaved: (updated: Announcement) => void;
  onCancel: () => void;
  disabled?: boolean;
}

export function AnnouncementEditForm({
  announcement,
  currentProfile,
  onSaved,
  onCancel,
  disabled = false,
}: AnnouncementEditFormProps) {
  const [title, setTitle] = useState(announcement.title);
  const [content, setContent] = useState(announcement.content);
  const [priority, setPriority] = useState<AnnouncementPriority>(
    announcement.priority
  );
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>("keep");
  const [expiryCustom, setExpiryCustom] = useState("");
  const [isOfficial, setIsOfficial] = useState(announcement.is_official);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const dev = isDeveloper(currentProfile);
  const busy = disabled || saving;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const expiryRes = resolveExpiry(expiryPreset, expiryCustom);
    if (!expiryRes.ok) {
      setErrorMsg(expiryRes.error);
      return;
    }

    const payload: {
      id: string;
      title: string;
      content: string;
      priority: AnnouncementPriority;
      expires_at?: string | null;
      is_official?: boolean;
    } = {
      id: announcement.id,
      title,
      content,
      priority,
    };

    if (expiryRes.value !== undefined) {
      payload.expires_at = expiryRes.value;
    }
    if (dev && isOfficial !== announcement.is_official) {
      payload.is_official = isOfficial;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/announcements", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        announcement?: Announcement;
        error?: string;
      };
      if (!res.ok || !data.announcement) {
        setErrorMsg(data.error ?? "Impossible de mettre à jour l'annonce.");
        return;
      }
      onSaved(data.announcement);
    } catch {
      setErrorMsg("Erreur réseau lors de la mise à jour.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-2.5 space-y-2.5">
      <input
        type="text"
        required
        disabled={busy}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Titre de l'annonce"
        className="w-full rounded-[3px] border border-grid-line bg-paper px-3 py-1.5 font-mono text-xs text-ink focus:border-blueprint focus:outline-none disabled:opacity-60"
      />

      <textarea
        rows={4}
        required
        disabled={busy}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Contenu..."
        className="w-full rounded-[3px] border border-grid-line bg-paper px-3 py-1.5 font-mono text-xs text-ink focus:border-blueprint focus:outline-none disabled:opacity-60"
      />

      <select
        disabled={busy}
        value={priority}
        onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
        className="w-full rounded-[3px] border border-grid-line bg-paper px-2.5 py-1.5 font-mono text-xs text-ink focus:border-blueprint focus:outline-none disabled:opacity-60"
      >
        <option value="normal">Priorité Normale</option>
        <option value="urgent">Priorité Urgente</option>
      </select>

      <ExpirySelect
        preset={expiryPreset}
        onPresetChange={setExpiryPreset}
        customInput={expiryCustom}
        onCustomInputChange={setExpiryCustom}
        disabled={busy}
        showKeep
        currentExpiresAt={announcement.expires_at}
      />

      {dev && (
        <label className="flex cursor-pointer items-center gap-2.5 rounded-[3px] border border-amber-500/40 bg-amber-50/50 px-3 py-2 font-mono text-[11px] font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-200">
          <input
            type="checkbox"
            disabled={busy}
            checked={isOfficial}
            onChange={(e) => setIsOfficial(e.target.checked)}
            className="h-4 w-4 accent-amber-600"
          />
          <Pin className="h-3.5 w-3.5 shrink-0" />
          <span>Avis officiel épinglé</span>
        </label>
      )}

      {errorMsg && (
        <p className="rounded-[2px] border border-red-300 bg-red-50 px-3 py-1.5 font-mono text-[11px] text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
          {errorMsg}
        </p>
      )}

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="inline-flex items-center gap-1 rounded-[3px] border border-grid-line bg-paper px-2.5 py-1.5 font-mono text-[11px] text-slate-body hover:border-ink disabled:opacity-60"
        >
          <X className="h-3.5 w-3.5" />
          Annuler
        </button>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-1 rounded-[3px] border border-blueprint bg-blueprint px-3 py-1.5 font-mono text-[11px] font-semibold text-white hover:bg-blueprint-hover disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
          Enregistrer
        </button>
      </div>
    </form>
  );
}
