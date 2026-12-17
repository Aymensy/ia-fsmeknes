"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save, Timer } from "lucide-react";
import {
  casablancaInputToIso,
  formatCasablancaDateTime,
  isoToCasablancaInput,
} from "@/lib/casablanca-time";
import type { SiteCountdown } from "@/lib/types";

interface AdminCountdownCardProps {
  initialCountdown: SiteCountdown | null;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

const DEFAULT_TITLE = "Examens • Session S1";
const DEFAULT_TARGET_ISO = "2027-01-15T07:30:00.000Z";

export function AdminCountdownCard({
  initialCountdown,
  onNotify,
  onError,
}: AdminCountdownCardProps) {
  const router = useRouter();
  const [isEnabled, setIsEnabled] = useState(
    initialCountdown?.is_enabled ?? false
  );
  const [title, setTitle] = useState(initialCountdown?.title ?? DEFAULT_TITLE);
  const [casablancaInput, setCasablancaInput] = useState(() =>
    isoToCasablancaInput(initialCountdown?.target_at ?? DEFAULT_TARGET_ISO)
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!initialCountdown) return;
    setIsEnabled(initialCountdown.is_enabled);
    setTitle(initialCountdown.title);
    setCasablancaInput(isoToCasablancaInput(initialCountdown.target_at));
  }, [initialCountdown]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    const targetIso = casablancaInputToIso(casablancaInput);
    if (!targetIso) {
      onError("Date/heure cible invalide (format Africa/Casablanca requis).");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/countdown", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_enabled: isEnabled,
          title: title.trim(),
          target_at: targetIso,
        }),
      });
      const data = (await res.json()) as {
        countdown?: SiteCountdown;
        error?: string;
      };
      if (!res.ok || !data.countdown) {
        onError(data.error ?? "Échec de mise à jour du compte à rebours.");
        return;
      }

      setIsEnabled(data.countdown.is_enabled);
      setTitle(data.countdown.title);
      setCasablancaInput(isoToCasablancaInput(data.countdown.target_at));
      onNotify(
        data.countdown.is_enabled
          ? `Compte à rebours activé (${formatCasablancaDateTime(
              data.countdown.target_at
            )}).`
          : "Compte à rebours enregistré (masqué sur le portail)."
      );
      router.refresh();
    } catch {
      onError("Erreur réseau lors de la sauvegarde du compte à rebours.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-label="Gestion du compte à rebours des examens"
      className="mb-6 rounded-[4px] border border-grid-line bg-surface p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-ink">
          <Timer className="h-4 w-4 text-blueprint" />
          <span>Compte à rebours des examens (`site_countdown`)</span>
        </div>
        <span
          className={`rounded-[2px] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
            isEnabled
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              : "bg-grid-line text-slate-meta"
          }`}
        >
          {isEnabled ? "ACTIF SUR LE PORTAIL" : "MASQUÉ PAR DÉFAUT"}
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid items-end gap-3 sm:grid-cols-12"
      >
        <div className="sm:col-span-5">
          <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-meta">
            Titre de la bannière (max 80)
          </label>
          <input
            type="text"
            required
            maxLength={80}
            disabled={saving}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Examens • Session S1"
            className="w-full rounded-[3px] border border-grid-line bg-paper px-2.5 py-2 font-mono text-xs text-ink outline-none focus:border-blueprint disabled:opacity-60"
          />
        </div>

        <div className="sm:col-span-4">
          <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-meta">
            Date &amp; heure cible (Africa/Casablanca)
          </label>
          <input
            type="datetime-local"
            required
            disabled={saving}
            value={casablancaInput}
            onChange={(e) => setCasablancaInput(e.target.value)}
            className="w-full rounded-[3px] border border-grid-line bg-paper px-2.5 py-2 font-mono text-xs text-ink outline-none focus:border-blueprint disabled:opacity-60"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-3">
          <label className="flex cursor-pointer items-center gap-2 font-mono text-xs font-medium text-ink">
            <input
              type="checkbox"
              disabled={saving}
              checked={isEnabled}
              onChange={(e) => setIsEnabled(e.target.checked)}
              className="h-4 w-4 accent-blueprint"
            />
            <span>Afficher</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint px-3.5 py-1.5 font-mono text-xs font-semibold text-white transition-colors hover:bg-blueprint-hover disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>Enregistrer</span>
          </button>
        </div>
      </form>
    </section>
  );
}
