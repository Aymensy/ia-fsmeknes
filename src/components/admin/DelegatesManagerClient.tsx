"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Check,
  Code2,
  Loader2,
  LogOut,
  Save,
  Shield,
  Users,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PERMISSION_KEYS, PERMISSION_META } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/client";
import type { DelegatePermissions, PermissionKey, UserProfile, UserRole } from "@/lib/types";

interface DelegatesManagerClientProps {
  currentProfile: UserProfile;
  initialProfiles: UserProfile[];
}

export function DelegatesManagerClient({
  currentProfile,
  initialProfiles,
}: DelegatesManagerClientProps) {
  const router = useRouter();
  const [profiles, setProfiles] = useState<UserProfile[]>(initialProfiles);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const developerCount = profiles.filter((p) => p.role === "developer").length;

  function updateLocalRole(id: string, role: UserRole) {
    setProfiles((prev) =>
      prev.map((p) => (p.id === id ? { ...p, role } : p))
    );
  }

  function updateLocalIdentity(
    id: string,
    field: "display_name" | "custom_title",
    value: string
  ) {
    setProfiles((prev) =>
      prev.map((p) => (p.id === id ? { ...p, [field]: value } : p))
    );
  }

  function toggleLocalPermission(id: string, key: PermissionKey) {
    setProfiles((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              permissions: {
                ...p.permissions,
                [key]: !p.permissions[key],
              },
            }
          : p
      )
    );
  }

  async function handleSave(profile: UserProfile) {
    setStatusMsg(null);
    setErrorMsg(null);
    setSavingId(profile.id);

    try {
      const payload: {
        id: string;
        role: UserRole;
        display_name: string | null;
        custom_title: string | null;
        permissions: DelegatePermissions;
      } = {
        id: profile.id,
        role: profile.role,
        display_name: profile.display_name ?? null,
        custom_title: profile.custom_title ?? null,
        permissions: profile.permissions,
      };

      const res = await fetch("/api/admin/delegates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        profile?: UserProfile;
        error?: string;
      };

      if (!res.ok || !data.profile) {
        setErrorMsg(data.error ?? "Impossible d'enregistrer les modifications.");
        return;
      }

      setProfiles((prev) =>
        prev.map((p) => (p.id === data.profile!.id ? data.profile! : p))
      );
      setStatusMsg(`Permissions mises à jour pour ${data.profile.email}.`);
    } catch {
      setErrorMsg("Erreur réseau lors de l'enregistrement.");
    } finally {
      setSavingId(null);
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
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-blueprint">
                <Code2 className="h-3.5 w-3.5" />
                [ CONSOLE DÉVELOPPEUR • {currentProfile.email} ]
              </span>
              <h1 className="font-pixel text-xl font-bold uppercase text-ink">
                Rôles &amp; Permissions des Délégués
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle compact />
            <Link
              href="/chef"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-amber-500/50 bg-amber-100/80 px-3 py-1.5 font-mono text-xs font-semibold text-amber-900 hover:border-amber-500 dark:border-amber-500/40 dark:bg-amber-900/40 dark:text-amber-200"
            >
              <Building2 className="h-3.5 w-3.5" />
              Portail /chef
            </Link>
            <Link
              href="/admin"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-grid-line bg-paper px-3 py-1.5 font-mono text-xs text-ink hover:border-blueprint hover:text-blueprint"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Panneau Admin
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

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-5 rounded-[4px] border border-blueprint/30 bg-blueprint-tint/60 p-4 font-mono text-xs text-ink">
          <div className="flex items-center gap-2 font-bold text-blueprint">
            <Users className="h-4 w-4" />
            Hiérarchie d&apos;accès (4 niveaux)
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-body">
            <strong>Developer</strong> contrôle tous les rôles, badges, avis officiels et permissions.{" "}
            <strong>Admin</strong> possède la modération générale sans modifier les rôles ni les avis officiels.{" "}
            <strong>Chef de Département (/chef)</strong> publie et gère ses avis officiels épinglés sans modération technique.{" "}
            <strong>Delegate</strong> suit strictement la matrice ci-dessous, vérifiée côté serveur et PostgreSQL RLS.
          </p>
        </div>

        {statusMsg && (
          <div className="mb-4 rounded-[3px] border border-emerald-400 bg-emerald-50 px-4 py-2.5 font-mono text-xs text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="mb-4 rounded-[3px] border border-red-400 bg-red-50 px-4 py-2.5 font-mono text-xs text-red-700 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200">
            {errorMsg}
          </div>
        )}

        <div className="space-y-4">
          {profiles.map((profile) => {
            const isSaving = savingId === profile.id;
            const isLastDeveloper =
              profile.role === "developer" && developerCount <= 1;

            return (
              <section
                key={profile.id}
                className="rounded-[4px] border border-grid-line bg-surface p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-grid-line pb-3">
                  <div>
                    <p className="font-mono text-sm font-bold text-ink">
                      {profile.email}
                    </p>
                    <p className="font-mono text-[10px] text-slate-meta">
                      UID : {profile.id}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2 font-mono text-xs">
                      <span className="text-slate-meta">Rôle :</span>
                      <select
                        disabled={isSaving || isLastDeveloper}
                        value={profile.role}
                        onChange={(e) =>
                          updateLocalRole(profile.id, e.target.value as UserRole)
                        }
                        title={
                          isLastDeveloper
                            ? "Le dernier compte développeur ne peut pas être rétrogradé"
                            : undefined
                        }
                        className="rounded-[3px] border border-grid-line bg-paper px-2.5 py-1.5 font-mono text-xs font-semibold text-ink disabled:opacity-60"
                      >
                        <option value="developer">developer</option>
                        <option value="admin">admin</option>
                        <option value="chef">chef (Chef de Département)</option>
                        <option value="delegate">delegate</option>
                      </select>
                    </label>

                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleSave(profile)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint px-3.5 py-1.5 font-mono text-xs font-semibold text-white transition-colors hover:bg-blueprint-hover disabled:opacity-60"
                    >
                      {isSaving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Enregistrer
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="block font-mono text-[11px]">
                    <span className="mb-1 block font-semibold uppercase tracking-wider text-slate-meta">
                      Nom affiché (max 40)
                    </span>
                    <input
                      type="text"
                      maxLength={40}
                      disabled={isSaving}
                      value={profile.display_name ?? ""}
                      onChange={(e) =>
                        updateLocalIdentity(
                          profile.id,
                          "display_name",
                          e.target.value
                        )
                      }
                      placeholder="Ex: Ayman"
                      className="w-full rounded-[3px] border border-grid-line bg-paper px-2.5 py-1.5 font-mono text-xs text-ink outline-none placeholder:text-slate-meta focus:border-blueprint disabled:opacity-60"
                    />
                  </label>

                  <label className="block font-mono text-[11px]">
                    <span className="mb-1 block font-semibold uppercase tracking-wider text-slate-meta">
                      Badge personnalisé (max 60)
                    </span>
                    <input
                      type="text"
                      maxLength={60}
                      disabled={isSaving}
                      value={profile.custom_title ?? ""}
                      onChange={(e) =>
                        updateLocalIdentity(
                          profile.id,
                          "custom_title",
                          e.target.value
                        )
                      }
                      placeholder="Ex: Délégué S1"
                      className="w-full rounded-[3px] border border-grid-line bg-paper px-2.5 py-1.5 font-mono text-xs text-ink outline-none placeholder:text-slate-meta focus:border-blueprint disabled:opacity-60"
                    />
                  </label>
                </div>

                {profile.role === "delegate" ? (
                  <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {PERMISSION_KEYS.map((key) => {
                      const enabled = profile.permissions[key] === true;
                      const meta = PERMISSION_META[key];
                      return (
                        <label
                          key={key}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-[3px] border p-3 transition-colors ${
                            enabled
                              ? "border-blueprint bg-blueprint-tint/60"
                              : "border-grid-line bg-paper hover:border-blueprint/50"
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={isSaving}
                            checked={enabled}
                            onChange={() =>
                              toggleLocalPermission(profile.id, key)
                            }
                            className="mt-0.5 h-4 w-4 shrink-0 accent-blueprint"
                          />
                          <div className="min-w-0">
                            <p className="font-mono text-xs font-semibold text-ink">
                              {meta.label}
                            </p>
                            <p className="mt-0.5 font-mono text-[10px] leading-snug text-slate-body">
                              {meta.description}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                ) : profile.role === "chef" ? (
                  <div className="mt-3 flex items-center gap-2 rounded-[3px] border border-amber-500/40 bg-amber-50/50 px-3 py-2 font-mono text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-200">
                    <Building2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <Check className="h-3 w-3" />
                      Espace dédié /chef uniquement — publie des avis officiels épinglés (aucun accès aux journaux, bannissements ou rôles)
                    </span>
                  </div>
                ) : (
                  <div className="mt-3 flex items-center gap-2 rounded-[3px] border border-grid-line bg-paper px-3 py-2 font-mono text-[11px] text-slate-body">
                    <Shield className="h-3.5 w-3.5 text-blueprint" />
                    <span className="inline-flex items-center gap-1 font-semibold text-blueprint">
                      <Check className="h-3 w-3" />
                      {profile.role === "developer"
                        ? "Accès complet (système + rôles + modération + avis officiels)"
                        : "Accès complet à la modération (sans gestion des rôles ni avis officiels)"}
                    </span>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}
