import React from "react";
import { redirect } from "next/navigation";
import { AdminDashboardClient } from "@/components/AdminDashboardClient";
import { ANNOUNCEMENT_SELECT } from "@/lib/announcement-select";
import { getAuthProfile } from "@/lib/auth-server";
import { BUG_REPORT_SELECT } from "@/lib/bug-server";
import { can, hasAnyAdminPanelPermission, isAdminOrDeveloper } from "@/lib/permissions";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type {
  ActivityLog,
  Announcement,
  BannedDevice,
  BugReport,
  Module,
  Semester,
  SiteCountdown,
  StorageUsageStats,
} from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminPage() {
  const res = await getAuthProfile();
  if (res.status !== 200 || !res.auth) {
    redirect("/admin/login");
  }

  const profile = res.auth.profile;
  if (profile.role === "chef") {
    redirect("/chef");
  }
  if (!hasAnyAdminPanelPermission(profile)) {
    redirect("/delegate");
  }

  const supabase = await createClient();
  const canViewLogs =
    can(profile, "can_delete_files") || can(profile, "can_ban_devices");
  const canViewBans = can(profile, "can_ban_devices");
  const canViewStructure = can(profile, "can_manage_modules");

  const [logsRes, bansRes, semestersRes, modulesRes, announcementsRes] =
    await Promise.all([
      canViewLogs
        ? supabase
            .from("activity_logs")
            .select(
              "id, resource_id, file_name, semester_code, module_name, category, device_id, user_agent, ip_address, ip_subnet, created_at"
            )
            .order("created_at", { ascending: false })
            .limit(200)
        : Promise.resolve({ data: [] as ActivityLog[] }),
      canViewBans
        ? supabase
            .from("banned_devices")
            .select("device_id, reason, banned_by, created_at")
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] as BannedDevice[] }),
      canViewStructure
        ? supabase
            .from("semesters")
            .select("id, code, label, is_active, display_order, created_at")
            .order("display_order", { ascending: true })
        : Promise.resolve({ data: [] as Semester[] }),
      canViewStructure
        ? supabase
            .from("modules")
            .select("id, semester_id, name, code, display_order, created_at")
            .order("display_order", { ascending: true })
        : Promise.resolve({ data: [] as Module[] }),
      supabase
        .from("announcements")
        .select(ANNOUNCEMENT_SELECT)
        .order("is_official", { ascending: false })
        .order("priority", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

  const rawLogs = (logsRes.data as ActivityLog[] | null) ?? [];
  const resourceIds = rawLogs
    .map((l) => l.resource_id)
    .filter((id): id is string => Boolean(id));

  let existingIds = new Set<string>();
  if (canViewLogs && resourceIds.length > 0) {
    const reader = process.env.SUPABASE_SERVICE_ROLE_KEY
      ? getSupabaseAdmin()
      : supabase;
    const { data: existingResources } = await reader
      .from("resources")
      .select("id")
      .in("id", resourceIds);
    existingIds = new Set((existingResources ?? []).map((r) => r.id));
  }

  const enrichedLogs = rawLogs.map((l) => ({
    ...l,
    resource_exists: l.resource_id ? existingIds.has(l.resource_id) : false,
  }));

  let storageUsage: StorageUsageStats | null = null;
  let initialCountdown: SiteCountdown | null = null;
  let initialBugs: BugReport[] = [];
  let initialOpenBugsCount = 0;

  if (isAdminOrDeveloper(profile) && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const adminClient = getSupabaseAdmin();
      const [usageRes, countdownRes, bugsRes, openBugsCountRes] =
        await Promise.all([
          adminClient.rpc("get_storage_usage"),
          adminClient
            .from("site_countdown")
            .select("id, is_enabled, title, target_at, updated_at")
            .eq("id", 1)
            .maybeSingle(),
          adminClient
            .from("bug_reports")
            .select(BUG_REPORT_SELECT)
            .eq("status", "open")
            .order("last_seen_at", { ascending: false })
            .limit(100),
          adminClient
            .from("bug_reports")
            .select("id", { count: "exact", head: true })
            .eq("status", "open"),
        ]);
      const row = Array.isArray(usageRes.data)
        ? usageRes.data[0]
        : usageRes.data;
      if (!usageRes.error && row && typeof row === "object") {
        const r = row as Record<string, unknown>;
        storageUsage = {
          total_bytes: Number(r.total_bytes) || 0,
          object_count: Number(r.object_count) || 0,
          academic_files_bytes: Number(r.academic_files_bytes) || 0,
          academic_files_count: Number(r.academic_files_count) || 0,
          announcement_media_bytes: Number(r.announcement_media_bytes) || 0,
          announcement_media_count: Number(r.announcement_media_count) || 0,
        };
      }
      if (!countdownRes.error && countdownRes.data) {
        initialCountdown = countdownRes.data as SiteCountdown;
      }
      if (!bugsRes.error && bugsRes.data) {
        initialBugs = bugsRes.data as unknown as BugReport[];
      }
      if (!openBugsCountRes.error && typeof openBugsCountRes.count === "number") {
        initialOpenBugsCount = openBugsCountRes.count;
      }
    } catch {
      storageUsage = null;
    }
  }

  return (
    <AdminDashboardClient
      currentProfile={profile}
      initialLogs={enrichedLogs}
      initialBans={(bansRes.data as BannedDevice[] | null) ?? []}
      initialSemesters={(semestersRes.data as Semester[] | null) ?? []}
      initialModules={(modulesRes.data as Module[] | null) ?? []}
      initialAnnouncements={(announcementsRes.data as Announcement[] | null) ?? []}
      initialBugs={initialBugs}
      initialOpenBugsCount={initialOpenBugsCount}
      storageUsage={storageUsage}
      initialCountdown={initialCountdown}
    />
  );
}
