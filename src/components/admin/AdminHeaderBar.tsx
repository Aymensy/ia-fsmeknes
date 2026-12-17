"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Ban,
  Bug,
  Building2,
  Download,
  Layers,
  Loader2,
  LogOut,
  Megaphone,
  Users,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { isAdminOrDeveloper, isDeveloper } from "@/lib/permissions";
import type { UserProfile } from "@/lib/types";

export type AdminTab = "logs" | "bans" | "structure" | "announcements" | "bugs";

interface AdminHeaderBarProps {
  currentProfile: UserProfile;
  visibleTabs: AdminTab[];
  activeTab: AdminTab;
  onTabChange: (tab: AdminTab) => void;
  logsCount: number;
  bansCount: number;
  announcementsCount: number;
  openBugsCount: number;
  statusMsg: string | null;
  errorMsg: string | null;
  backupBusy?: boolean;
  onDownloadBackup?: () => void;
  onSignOut: () => void;
}

function getRoleBadgeLabel(profile: UserProfile): string {
  if (profile.role === "developer") return "DÉVELOPPEUR";
  if (profile.role === "admin") return "ADMIN";
  if (profile.role === "chef") return "CHEF DE DÉPARTEMENT";
  return "DÉLÉGUÉ";
}

export function AdminHeader({
  currentProfile,
  backupBusy = false,
  onDownloadBackup,
  onSignOut,
}: Pick<
  AdminHeaderBarProps,
  "currentProfile" | "backupBusy" | "onDownloadBackup" | "onSignOut"
>) {
  const showDelegatesLink = isDeveloper(currentProfile);
  const showBackup = isAdminOrDeveloper(currentProfile) && onDownloadBackup;

  return (
    <header className="border-b border-grid-line bg-surface">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <BrandLogo className="h-9 w-9 sm:h-10 sm:w-10" />
          <div>
            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-blueprint">
              [ {getRoleBadgeLabel(currentProfile)} • {currentProfile.email} ]
            </span>
            <h1 className="font-pixel text-xl font-bold uppercase text-ink">
              Modération &amp; Sécurité — IA FS Meknès
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ThemeToggle compact />
          {showDelegatesLink && (
            <>
              <Link
                href="/chef"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-amber-500/50 bg-amber-100/80 px-3 py-1.5 font-mono text-xs font-semibold text-amber-900 transition-colors hover:border-amber-500 dark:border-amber-500/40 dark:bg-amber-900/40 dark:text-amber-200"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>Espace Chef</span>
              </Link>
              <Link
                href="/admin/delegates"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint px-3 py-1.5 font-mono text-xs font-semibold text-white transition-colors hover:bg-blueprint-hover"
              >
                <Users className="h-3.5 w-3.5" />
                <span>Rôles &amp; Délégués</span>
              </Link>
            </>
          )}
          {showBackup && (
            <button
              type="button"
              disabled={backupBusy}
              onClick={onDownloadBackup}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-blueprint bg-blueprint-tint px-3 py-1.5 font-mono text-xs font-semibold text-blueprint transition-colors hover:bg-blueprint hover:text-white disabled:opacity-60"
            >
              {backupBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Télécharger Backup (JSON)</span>
            </button>
          )}
          <Link
            href="/"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-grid-line bg-paper px-3 py-1.5 font-mono text-xs text-ink hover:border-blueprint hover:text-blueprint"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Portail public
          </Link>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[3px] border border-grid-line bg-surface px-3 py-1.5 font-mono text-xs text-red-600 hover:border-red-500 dark:text-red-400"
          >
            <LogOut className="h-3.5 w-3.5" />
            Déconnexion
          </button>
        </div>
      </div>
    </header>
  );
}

export function AdminTabBar({
  visibleTabs,
  activeTab,
  onTabChange,
  logsCount,
  bansCount,
  announcementsCount,
  openBugsCount,
  statusMsg,
  errorMsg,
}: Pick<
  AdminHeaderBarProps,
  | "visibleTabs"
  | "activeTab"
  | "onTabChange"
  | "logsCount"
  | "bansCount"
  | "announcementsCount"
  | "openBugsCount"
  | "statusMsg"
  | "errorMsg"
>) {
  const allTabs: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: "logs", label: `Journaux (${logsCount})`, icon: Activity },
    { id: "bans", label: `Bannis (${bansCount})`, icon: Ban },
    { id: "structure", label: "Semestres & Modules", icon: Layers },
    {
      id: "announcements",
      label: `Annonces (${announcementsCount})`,
      icon: Megaphone,
    },
    { id: "bugs", label: "Bugs", badge: openBugsCount, icon: Bug },
  ];
  const tabs = allTabs.filter((t) => visibleTabs.includes(t.id));

  return (
    <>
      <div className="mb-6 flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`inline-flex items-center gap-2 rounded-[3px] border px-4 py-2 font-mono text-xs font-semibold transition-all ${
                active
                  ? "border-blueprint bg-blueprint text-white shadow-blueprint-sm"
                  : "border-grid-line bg-surface text-slate-body hover:border-blueprint/60"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {typeof tab.badge === "number" && (
                <span
                  className={`rounded-[2px] px-1.5 py-0.5 text-[10px] font-bold ${
                    active
                      ? "bg-white/20 text-white"
                      : tab.badge > 0
                        ? "bg-red-600 text-white"
                        : "bg-grid-line text-slate-meta"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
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
    </>
  );
}
