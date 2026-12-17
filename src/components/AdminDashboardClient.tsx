"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminAnnouncementsTab } from "@/components/admin/AdminAnnouncementsTab";
import { AdminBansTab, BanDeviceModal } from "@/components/admin/AdminBansTab";
import { AdminBugsTab } from "@/components/admin/AdminBugsTab";
import { AdminCountdownCard } from "@/components/admin/AdminCountdownCard";
import { AdminHeader, AdminTabBar, type AdminTab } from "@/components/admin/AdminHeaderBar";
import { AdminLogsTab } from "@/components/admin/AdminLogsTab";
import { AdminStorageMeter } from "@/components/admin/AdminStorageMeter";
import { AdminStructureTab } from "@/components/admin/AdminStructureTab";
import {
  apiBanDevice,
  apiCreateModule,
  apiCreateSemester,
  apiDeleteAnnouncement,
  apiDeleteModule,
  apiDeleteResource,
  apiDeleteSemester,
  apiFetchLogs,
  apiToggleSemester,
  apiUnbanDevice,
} from "@/components/admin/adminApi";
import { sortAnnouncements } from "@/lib/announcements";
import { can, isAdminOrDeveloper } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/client";
import type {
  ActivityLog,
  Announcement,
  BannedDevice,
  BugReport,
  Module,
  Semester,
  SiteCountdown,
  StorageUsageStats,
  UserProfile,
} from "@/lib/types";

interface AdminDashboardClientProps {
  currentProfile: UserProfile;
  initialLogs: ActivityLog[];
  initialBans: BannedDevice[];
  initialSemesters: Semester[];
  initialModules: Module[];
  initialAnnouncements: Announcement[];
  initialBugs?: BugReport[];
  initialOpenBugsCount?: number;
  storageUsage?: StorageUsageStats | null;
  initialCountdown?: SiteCountdown | null;
}

export function AdminDashboardClient({
  currentProfile,
  initialLogs,
  initialBans,
  initialSemesters,
  initialModules,
  initialAnnouncements,
  initialBugs = [],
  initialOpenBugsCount = 0,
  storageUsage = null,
  initialCountdown = null,
}: AdminDashboardClientProps) {
  const router = useRouter();

  const canViewBugs = isAdminOrDeveloper(currentProfile);
  const canDeleteFiles = can(currentProfile, "can_delete_files");
  const canBanDevices = can(currentProfile, "can_ban_devices");
  const canManageModules = can(currentProfile, "can_manage_modules");
  const canPostAnnouncements = can(currentProfile, "can_post_announcements");
  const canDeleteOwnAnnouncements = can(
    currentProfile,
    "can_delete_own_announcements"
  );
  const canDeleteAnyAnnouncement = can(
    currentProfile,
    "can_delete_any_announcement"
  );

  const visibleTabs = useMemo<AdminTab[]>(() => {
    const tabs: AdminTab[] = [];
    if (canDeleteFiles || canBanDevices) tabs.push("logs");
    if (canBanDevices) tabs.push("bans");
    if (canManageModules) tabs.push("structure");
    if (
      canPostAnnouncements ||
      canDeleteOwnAnnouncements ||
      canDeleteAnyAnnouncement
    ) {
      tabs.push("announcements");
    }
    if (canViewBugs) tabs.push("bugs");
    return tabs.length > 0 ? tabs : ["announcements"];
  }, [
    canDeleteFiles,
    canBanDevices,
    canManageModules,
    canPostAnnouncements,
    canDeleteOwnAnnouncements,
    canDeleteAnyAnnouncement,
    canViewBugs,
  ]);

  const [activeTab, setActiveTab] = useState<AdminTab>(
    visibleTabs[0] ?? "announcements"
  );
  const [logs, setLogs] = useState<ActivityLog[]>(initialLogs);
  const [bans, setBans] = useState<BannedDevice[]>(initialBans);
  const [semesters, setSemesters] = useState<Semester[]>(initialSemesters);
  const [modules, setModules] = useState<Module[]>(initialModules);
  const [announcements, setAnnouncements] = useState<Announcement[]>(initialAnnouncements);
  const [openBugsCount, setOpenBugsCount] = useState<number>(initialOpenBugsCount);

  useEffect(() => {
    setOpenBugsCount(initialOpenBugsCount);
  }, [initialOpenBugsCount]);

  useEffect(() => {
    setLogs(initialLogs);
  }, [initialLogs]);

  useEffect(() => {
    setBans(initialBans);
  }, [initialBans]);

  useEffect(() => {
    setSemesters(initialSemesters);
  }, [initialSemesters]);

  useEffect(() => {
    setModules(initialModules);
  }, [initialModules]);

  useEffect(() => {
    setAnnouncements(initialAnnouncements);
  }, [initialAnnouncements]);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);

  const [banTargetDeviceId, setBanTargetDeviceId] = useState<string | null>(null);
  const [banReason, setBanReason] = useState(
    "Non-respect de la charte étudiante (spam / fichier inapproprié)"
  );
  const [purgeDeviceFiles, setPurgeDeviceFiles] = useState(canDeleteFiles);

  const [semCode, setSemCode] = useState("");
  const [semLabel, setSemLabel] = useState("");
  const [semOrder, setSemOrder] = useState(3);

  const [modSemesterId, setModSemesterId] = useState(initialSemesters[0]?.id ?? "");
  const [modName, setModName] = useState("");
  const [modCode, setModCode] = useState("");
  const [modOrder, setModOrder] = useState(1);

  const bannedSet = new Set(bans.map((b) => b.device_id));
  const notify = (msg: string) => { setErrorMsg(null); setStatusMsg(msg); };
  const notifyError = (msg: string) => { setStatusMsg(null); setErrorMsg(msg); };

  async function withBusy(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  }

  async function handleDownloadBackup() {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      const res = await fetch("/api/admin/backup");
      if (!res.ok) {
        notifyError("Impossible de télécharger le backup JSON.");
        return;
      }
      const blob = await res.blob();
      const cd = res.headers.get("content-disposition") ?? "";
      const match = cd.match(/filename="([^"]+)"/);
      const fallbackDate = new Date().toISOString().slice(0, 10);
      const filename = match?.[1] ?? `ia-fsmeknes-backup-${fallbackDate}.json`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify(`Backup téléchargé : ${filename}`);
    } catch {
      notifyError("Erreur lors du téléchargement du backup JSON.");
    } finally {
      setBackupBusy(false);
    }
  }

  const refreshLogs = () => withBusy(async () => {
    const { ok, data } = await apiFetchLogs();
    if (!ok) notifyError(data.error ?? "Erreur de rafraîchissement");
    else if (data.logs) { setLogs(data.logs); notify("Journaux mis à jour."); }
  });

  const handleDeleteFile = (resourceId: string) => {
    if (!confirm("Supprimer définitivement ce fichier du stockage et de la base ?")) return;
    return withBusy(async () => {
      const { ok, data } = await apiDeleteResource(resourceId);
      if (!ok) return notifyError(data.error ?? "Échec de suppression");
      setLogs((p) => p.map((l) => (l.resource_id === resourceId ? { ...l, resource_exists: false } : l)));
      notify("Fichier supprimé du stockage et de la base.");
      router.refresh();
    });
  };

  const handleConfirmBan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!banTargetDeviceId) return;
    return withBusy(async () => {
      const shouldPurge = canDeleteFiles && purgeDeviceFiles;
      const { ok, data } = await apiBanDevice(banTargetDeviceId, banReason, shouldPurge);
      if (!ok || !data.ban) return notifyError(data.error ?? "Impossible de bannir l'appareil.");
      setBans((p) => [data.ban!, ...p.filter((b) => b.device_id !== data.ban!.device_id)]);
      if (shouldPurge) {
        setLogs((p) => p.map((l) => (l.device_id === banTargetDeviceId ? { ...l, resource_exists: false } : l)));
      }
      notify(`Appareil ${banTargetDeviceId} banni.${data.purged_count ? ` ${data.purged_count} fichier(s) supprimé(s).` : ""}`);
      setBanTargetDeviceId(null);
      if (shouldPurge && data.purged_count) {
        router.refresh();
      }
    });
  };

  const handleUnban = (deviceId: string) => withBusy(async () => {
    const { ok, data } = await apiUnbanDevice(deviceId);
    if (!ok) return notifyError(data.error ?? "Impossible de débannir l'appareil.");
    setBans((p) => p.filter((b) => b.device_id !== deviceId));
    notify(`Appareil ${deviceId} débanni.`);
  });

  const handleCreateSemester = (e: React.FormEvent) => {
    e.preventDefault();
    return withBusy(async () => {
      const { ok, data } = await apiCreateSemester(semCode, semLabel, semOrder);
      if (!ok || !data.semester) return notifyError(data.error ?? "Erreur de création du semestre");
      setSemesters((p) => [...p, data.semester!].sort((a, b) => a.display_order - b.display_order));
      setSemCode(""); setSemLabel("");
      notify(`Semestre ${data.semester.code} ajouté.`);
    });
  };

  const handleToggleSemester = (sem: Semester) => withBusy(async () => {
    const { ok, data } = await apiToggleSemester(sem);
    if (!ok || !data.semester) return notifyError(data.error ?? "Impossible de modifier le semestre.");
    setSemesters((p) => p.map((s) => (s.id === sem.id ? data.semester! : s)));
    notify(`Semestre ${sem.code} mis à jour.`);
  });

  const handleDeleteSemester = (id: string) => {
    if (!confirm("Supprimer ce semestre et tous ses modules associés ?")) return;
    return withBusy(async () => {
      if (!(await apiDeleteSemester(id))) return notifyError("Suppression du semestre échouée.");
      setSemesters((p) => p.filter((s) => s.id !== id));
      setModules((p) => p.filter((m) => m.semester_id !== id));
      notify("Semestre supprimé.");
    });
  };

  const handleCreateModule = (e: React.FormEvent) => {
    e.preventDefault();
    return withBusy(async () => {
      const { ok, data } = await apiCreateModule(modSemesterId, modName, modCode, modOrder);
      if (!ok || !data.module) return notifyError(data.error ?? "Erreur de création du module.");
      setModules((p) => [...p, data.module!].sort((a, b) => a.display_order - b.display_order));
      setModName(""); setModCode("");
      notify(`Module ${data.module.name} ajouté.`);
    });
  };

  const handleDeleteModule = (id: string) => {
    if (!confirm("Supprimer ce module et ses ressources ?")) return;
    return withBusy(async () => {
      if (!(await apiDeleteModule(id))) return notifyError("Impossible de supprimer le module.");
      setModules((p) => p.filter((m) => m.id !== id));
      notify("Module supprimé.");
    });
  };

  const handleAnnouncementCreated = (
    announcement: Announcement,
    pushStats?: { configured: boolean; sent: number; failed: number; pruned: number }
  ) => {
    setAnnouncements((p) =>
      sortAnnouncements([
        announcement,
        ...p.filter((a) => a.id !== announcement.id),
      ])
    );
    const pushInfo =
      pushStats?.configured && pushStats.sent > 0
        ? ` Notification envoyée à ${pushStats.sent} appareil(s).`
        : "";
    notify(`Annonce publiée.${pushInfo}`);
    router.refresh();
  };

  const handleAnnouncementUpdated = (updated: Announcement) => {
    setAnnouncements((p) =>
      sortAnnouncements(p.map((a) => (a.id === updated.id ? updated : a)))
    );
    notify("Annonce mise à jour.");
    router.refresh();
  };

  const handleDeleteAnnouncement = (id: string) => withBusy(async () => {
    if (!(await apiDeleteAnnouncement(id))) return notifyError("Impossible de supprimer l'annonce.");
    setAnnouncements((p) => p.filter((a) => a.id !== id));
    notify("Annonce supprimée.");
    router.refresh();
  });

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  }

  function copyDeviceId(id: string) {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  return (
    <div className="flex-1 bg-paper text-ink">
      <AdminHeader
        currentProfile={currentProfile}
        backupBusy={backupBusy}
        onDownloadBackup={handleDownloadBackup}
        onSignOut={handleSignOut}
      />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {storageUsage && <AdminStorageMeter usage={storageUsage} />}
        {isAdminOrDeveloper(currentProfile) && (
          <AdminCountdownCard
            initialCountdown={initialCountdown}
            onNotify={notify}
            onError={notifyError}
          />
        )}
        <AdminTabBar
          visibleTabs={visibleTabs}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          logsCount={logs.length}
          bansCount={bans.length}
          announcementsCount={announcements.length}
          openBugsCount={openBugsCount}
          statusMsg={statusMsg}
          errorMsg={errorMsg}
        />
        {activeTab === "logs" && (canDeleteFiles || canBanDevices) && (
          <AdminLogsTab
            logs={logs}
            bannedSet={bannedSet}
            copiedId={copiedId}
            busy={busy}
            canDeleteFiles={canDeleteFiles}
            canBanDevices={canBanDevices}
            onRefresh={refreshLogs}
            onCopyDeviceId={copyDeviceId}
            onDeleteFile={handleDeleteFile}
            onSelectBanDevice={setBanTargetDeviceId}
          />
        )}
        {activeTab === "bans" && canBanDevices && (
          <AdminBansTab bans={bans} busy={busy} onUnban={handleUnban} />
        )}
        {activeTab === "structure" && canManageModules && (
          <AdminStructureTab
            semesters={semesters} modules={modules} busy={busy}
            semCode={semCode} onSemCodeChange={setSemCode}
            semLabel={semLabel} onSemLabelChange={setSemLabel}
            semOrder={semOrder} onSemOrderChange={setSemOrder}
            onCreateSemester={handleCreateSemester} onToggleSemester={handleToggleSemester}
            onDeleteSemester={handleDeleteSemester}
            modSemesterId={modSemesterId} onModSemesterIdChange={setModSemesterId}
            modCode={modCode} onModCodeChange={setModCode}
            modName={modName} onModNameChange={setModName}
            modOrder={modOrder} onModOrderChange={setModOrder}
            onCreateModule={handleCreateModule} onDeleteModule={handleDeleteModule}
          />
        )}
        {activeTab === "announcements" && (
          <AdminAnnouncementsTab
            currentProfile={currentProfile}
            announcements={announcements}
            busy={busy}
            onAnnouncementCreated={handleAnnouncementCreated}
            onAnnouncementUpdated={handleAnnouncementUpdated}
            onDeleteAnnouncement={handleDeleteAnnouncement}
          />
        )}
        {activeTab === "bugs" && canViewBugs && (
          <AdminBugsTab
            initialBugs={initialBugs}
            openCount={openBugsCount}
            onOpenCountChange={setOpenBugsCount}
            onNotify={notify}
            onError={notifyError}
          />
        )}
      </main>
      {canBanDevices && (
        <BanDeviceModal
          deviceId={banTargetDeviceId}
          banReason={banReason}
          onReasonChange={setBanReason}
          purgeFiles={purgeDeviceFiles}
          onPurgeFilesChange={setPurgeDeviceFiles}
          canPurgeFiles={canDeleteFiles}
          busy={busy}
          onCancel={() => setBanTargetDeviceId(null)}
          onSubmit={handleConfirmBan}
        />
      )}
    </div>
  );
}
