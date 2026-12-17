"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Lock, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { createClient } from "@/lib/supabase/client";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error || !data.user) {
        setErrorMsg("Identifiants incorrects ou compte non autorisé.");
        return;
      }

      const { data: profile, error: profileErr } = await supabase
        .from("profiles")
        .select("role, permissions")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profileErr || !profile) {
        await supabase.auth.signOut();
        setErrorMsg(
          "Ce compte ne dispose pas d'un rôle staff dans public.profiles."
        );
        return;
      }

      const rawNext = new URLSearchParams(window.location.search).get("next");
      const safeNext =
        rawNext && /^\/(?!\/)[a-zA-Z0-9/_-]*$/.test(rawNext) ? rawNext : null;

      if (profile.role === "chef") {
        router.push("/chef");
        router.refresh();
      } else if (profile.role === "developer") {
        const target =
          safeNext &&
          (safeNext.startsWith("/chef") ||
            safeNext.startsWith("/admin") ||
            safeNext.startsWith("/delegate"))
            ? safeNext
            : "/admin";
        router.push(target);
        router.refresh();
      } else if (profile.role === "admin") {
        router.push("/admin");
        router.refresh();
      } else if (profile.role === "delegate") {
        const perms =
          profile.permissions && typeof profile.permissions === "object"
            ? (profile.permissions as Record<string, unknown>)
            : {};
        const hasAdminTabs =
          perms.can_delete_files === true ||
          perms.can_ban_devices === true ||
          perms.can_manage_modules === true;
        router.push(hasAdminTabs ? "/admin" : "/delegate");
        router.refresh();
      } else {
        await supabase.auth.signOut();
        setErrorMsg("Rôle non autorisé.");
      }
    } catch {
      setErrorMsg("Erreur de connexion au serveur d'authentification.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="blueprint-grid flex flex-1 flex-col items-center justify-center bg-paper px-4 py-10">
      <div className="w-full max-w-md rounded-[4px] border border-grid-line bg-surface p-6 shadow-blueprint sm:p-8">
        <div className="mb-4 flex items-center justify-between border-b border-grid-line pb-3">
          <span className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-widest text-blueprint">
            <ShieldCheck className="h-4 w-4" />
            ACCÈS STAFF • FS MEKNÈS
          </span>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <Link
              href="/"
              className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-meta hover:text-blueprint"
            >
              <ArrowLeft className="h-3 w-3" />
              Retour
            </Link>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <BrandLogo className="h-9 w-9" />
          <h1 className="font-pixel text-xl font-bold uppercase text-ink">
            Administration, Département &amp; Délégués
          </h1>
        </div>
        <p className="mt-1 font-serif text-sm text-slate-body">
          Connectez-vous avec votre compte Supabase Auth vérifié pour gérer les
          annonces, modules ou journaux de sécurité.
        </p>

        <form onSubmit={handleLogin} className="mt-6 space-y-4">
          <div>
            <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-body">
              Email académique
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@umi.ac.ma"
              className="w-full rounded-[3px] border border-grid-line bg-paper px-3 py-2 font-mono text-xs text-ink outline-none focus:border-blueprint"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-body">
              Mot de passe
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-[3px] border border-grid-line bg-paper px-3 py-2 font-mono text-xs text-ink outline-none focus:border-blueprint"
            />
          </div>

          {errorMsg && (
            <div className="rounded-[3px] border border-red-400 bg-red-50 px-3 py-2 font-mono text-xs text-red-700 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-[3px] border border-blueprint bg-blueprint px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-white shadow-blueprint-sm transition-all hover:bg-blueprint-hover disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Vérification...
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" />
                Se connecter
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
