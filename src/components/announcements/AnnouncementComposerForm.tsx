"use client";

import React, { useEffect, useRef, useState } from "react";
import imageCompression from "browser-image-compression";
import { ImagePlus, Loader2, Megaphone, Pin, Plus, X } from "lucide-react";
import { AudioRecorderInput } from "@/components/announcements/AudioRecorderInput";
import { ExpirySelect } from "@/components/announcements/ExpirySelect";
import { type ExpiryPreset, resolveExpiry } from "@/lib/announcements";
import type { Announcement, AnnouncementPriority } from "@/lib/types";

interface PushStats {
  configured: boolean;
  sent: number;
  failed: number;
  pruned: number;
}

interface AnnouncementComposerFormProps {
  disabled?: boolean;
  allowOfficialToggle?: boolean;
  defaultOfficial?: boolean;
  lockOfficial?: boolean;
  onCreated: (announcement: Announcement, pushStats?: PushStats) => void;
}

const MAX_COMBINED_BYTES = 4.2 * 1024 * 1024; // Stay safely under Vercel serverless 4.5MB payload limit

export function AnnouncementComposerForm({
  disabled = false,
  allowOfficialToggle = false,
  defaultOfficial = false,
  lockOfficial = false,
  onCreated,
}: AnnouncementComposerFormProps) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [priority, setPriority] = useState<AnnouncementPriority>("normal");
  const [isOfficial, setIsOfficial] = useState<boolean>(
    lockOfficial || defaultOfficial
  );
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>(
    lockOfficial ? "permanent" : "7d"
  );
  const [expiryCustom, setExpiryCustom] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [compressingImage, setCompressingImage] = useState(false);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioDurationSeconds, setAudioDurationSeconds] = useState<number | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!imageFile) {
      setImagePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [imageFile]);

  async function handleImagePicked(e: React.ChangeEvent<HTMLInputElement>) {
    setErrorMsg(null);
    const raw = e.target.files?.[0];
    if (!raw) return;

    setCompressingImage(true);
    try {
      const compressed = await imageCompression(raw, {
        maxSizeMB: 0.9,
        maxWidthOrHeight: 1600,
        useWebWorker: true,
      });
      const finalFile =
        compressed instanceof File
          ? compressed
          : new File([compressed], raw.name, { type: raw.type || "image/jpeg" });
      setImageFile(finalFile);
    } catch {
      setErrorMsg("Impossible de traiter cette image (JPG, PNG ou WEBP requis).");
    } finally {
      setCompressingImage(false);
    }
  }

  function clearImage() {
    setImageFile(null);
    if (imageInputRef.current) imageInputRef.current.value = "";
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const expiryRes = resolveExpiry(expiryPreset, expiryCustom);
    if (!expiryRes.ok) {
      setErrorMsg(expiryRes.error);
      return;
    }

    const combinedBytes = (imageFile?.size ?? 0) + (audioFile?.size ?? 0);
    if (combinedBytes > MAX_COMBINED_BYTES) {
      setErrorMsg(
        "La taille combinée photo + audio dépasse 4,2 Mo. Compressez ou raccourcissez la note vocale."
      );
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("title", title);
      formData.append("content", content);
      formData.append("priority", priority);
      if (expiryRes.value !== undefined) {
        formData.append("expires_at", expiryRes.value ?? "");
      }
      if (lockOfficial || isOfficial) {
        formData.append("is_official", "true");
      }
      if (imageFile) formData.append("image", imageFile);
      if (audioFile) {
        formData.append("audio", audioFile);
        if (
          audioDurationSeconds !== null &&
          Number.isFinite(audioDurationSeconds) &&
          audioDurationSeconds >= 0
        ) {
          formData.append(
            "audio_duration_seconds",
            String(Math.round(audioDurationSeconds))
          );
        }
      }

      const res = await fetch("/api/announcements", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as {
        announcement?: Announcement;
        push_stats?: PushStats;
        error?: string;
      };

      if (!res.ok || !data.announcement) {
        setErrorMsg(data.error ?? "Échec de publication de l'annonce.");
        return;
      }

      onCreated(data.announcement, data.push_stats);
      setTitle("");
      setContent("");
      setPriority("normal");
      setIsOfficial(lockOfficial || defaultOfficial);
      setExpiryPreset(lockOfficial ? "permanent" : "7d");
      setExpiryCustom("");
      clearImage();
      setAudioFile(null);
      setAudioDurationSeconds(null);
    } catch {
      setErrorMsg("Erreur réseau lors de la publication.");
    } finally {
      setSubmitting(false);
    }
  }

  const busy = disabled || submitting || compressingImage;
  const effectiveOfficial = lockOfficial || isOfficial;

  return (
    <form
      onSubmit={handleSubmit}
      className={`space-y-3 rounded-[4px] border bg-surface p-5 ${
        effectiveOfficial
          ? "border-amber-500/60 shadow-blueprint-sm dark:border-amber-500/40"
          : "border-grid-line"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className={`flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider ${
            effectiveOfficial
              ? "text-amber-700 dark:text-amber-300"
              : "text-blueprint"
          }`}
        >
          {effectiveOfficial ? (
            <Pin className="h-4 w-4" />
          ) : (
            <Megaphone className="h-4 w-4" />
          )}
          {lockOfficial
            ? "Publier un avis officiel épinglé"
            : "Publier une annonce multimédia"}
        </div>
        {effectiveOfficial && (
          <span className="rounded-[2px] border border-amber-500/40 bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:border-amber-500/40 dark:bg-amber-900/50 dark:text-amber-200">
            ÉPINGLÉ EN HAUT
          </span>
        )}
      </div>

      <input
        type="text"
        required
        disabled={busy}
        placeholder={
          lockOfficial
            ? "Objet de l'avis (ex: Calendrier des rattrapages S1)"
            : "Titre (ex: Affichage notes Analyse 1)"
        }
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="w-full rounded-[3px] border border-grid-line bg-paper px-3 py-2 font-mono text-xs text-ink focus:border-blueprint focus:outline-none"
      />

      <textarea
        required
        rows={4}
        disabled={busy}
        placeholder={
          lockOfficial
            ? "Texte complet de l'avis officiel (dates, salles, consignes aux étudiants)..."
            : "Détails (date, salle, consigne)..."
        }
        value={content}
        onChange={(e) => setContent(e.target.value)}
        className="w-full rounded-[3px] border border-grid-line bg-paper px-3 py-2 font-mono text-xs text-ink focus:border-blueprint focus:outline-none"
      />

      <select
        disabled={busy}
        value={priority}
        onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
        className="w-full rounded-[3px] border border-grid-line bg-paper px-3 py-2 font-mono text-xs text-ink focus:border-blueprint focus:outline-none"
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
      />

      {allowOfficialToggle && !lockOfficial && (
        <label className="flex cursor-pointer items-center gap-2.5 rounded-[3px] border border-amber-500/40 bg-amber-50/50 px-3 py-2 font-mono text-[11px] font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-200">
          <input
            type="checkbox"
            disabled={busy}
            checked={isOfficial}
            onChange={(e) => setIsOfficial(e.target.checked)}
            className="h-4 w-4 accent-amber-600"
          />
          <Pin className="h-3.5 w-3.5 shrink-0" />
          <span>Épingler comme Avis Officiel du Département</span>
        </label>
      )}

      <div className="space-y-2 rounded-[3px] border border-grid-line bg-paper p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink">
            Photo / Affiche (optionnelle)
          </span>
          {imageFile && (
            <span className="font-mono text-[10px] text-blueprint">
              {Math.max(1, Math.round(imageFile.size / 1024))} Ko
            </span>
          )}
        </div>

        {!imageFile ? (
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-[3px] border border-dashed border-grid-line bg-surface px-3 py-2 hover:border-blueprint">
            <span className="flex items-center gap-2 font-mono text-[11px] text-slate-body">
              {compressingImage ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blueprint" />
                  Compression en cours...
                </>
              ) : (
                <>
                  <ImagePlus className="h-3.5 w-3.5 text-blueprint" />
                  Ajouter une photo (.jpg, .png, .webp)
                </>
              )}
            </span>
            <input
              ref={imageInputRef}
              type="file"
              disabled={busy}
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              onChange={handleImagePicked}
              className="hidden"
            />
            <span className="rounded-[2px] border border-blueprint/40 bg-blueprint-tint px-2 py-1 font-mono text-[10px] font-semibold text-blueprint">
              Choisir
            </span>
          </label>
        ) : (
          imagePreviewUrl && (
            <div className="relative overflow-hidden rounded-[3px] border border-grid-line bg-surface">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imagePreviewUrl}
                alt="Aperçu de la pièce jointe"
                className="max-h-44 w-full object-contain bg-paper"
              />
              <button
                type="button"
                disabled={busy}
                onClick={clearImage}
                aria-label="Retirer l'image"
                className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-red-200 bg-surface/95 text-red-600 hover:border-red-500 dark:border-red-800 dark:text-red-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        )}
      </div>

      <AudioRecorderInput
        audioFile={audioFile}
        disabled={busy}
        onChange={(f, durationSec) => {
          setErrorMsg(null);
          setAudioFile(f);
          setAudioDurationSeconds(durationSec);
        }}
      />

      {errorMsg && (
        <p className="rounded-[2px] border border-red-300 bg-red-50 px-3 py-2 font-mono text-[11px] text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
          {errorMsg}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[3px] border border-blueprint bg-blueprint px-4 py-2 font-mono text-xs font-semibold text-white transition-colors hover:bg-blueprint-hover disabled:opacity-60"
      >
        {submitting ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Publication &amp; notification...
          </>
        ) : (
          <>
            {effectiveOfficial ? (
              <Pin className="h-3.5 w-3.5" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            {effectiveOfficial
              ? "Publier l'avis officiel"
              : "Publier l'annonce"}
          </>
        )}
      </button>
    </form>
  );
}
