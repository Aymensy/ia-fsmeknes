"use client";

import type {
  ActivityLog,
  BannedDevice,
  BugReport,
  BugReportSource,
  BugReportStatus,
  Module,
  Semester,
} from "@/lib/types";

export async function apiFetchLogs() {
  const res = await fetch("/api/admin/logs");
  return {
    ok: res.ok,
    data: (await res.json()) as { logs?: ActivityLog[]; error?: string },
  };
}

export async function apiDeleteResource(resourceId: string) {
  const res = await fetch(
    `/api/admin/resources?id=${encodeURIComponent(resourceId)}`,
    { method: "DELETE" }
  );
  return {
    ok: res.ok,
    data: (await res.json()) as { ok?: boolean; error?: string },
  };
}

export async function apiBanDevice(
  deviceId: string,
  reason: string,
  purgeFiles: boolean
) {
  const res = await fetch("/api/admin/bans", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      device_id: deviceId,
      reason,
      purge_files: purgeFiles,
    }),
  });
  return {
    ok: res.ok,
    data: (await res.json()) as {
      ban?: BannedDevice;
      purged_count?: number;
      error?: string;
    },
  };
}

export async function apiUnbanDevice(deviceId: string) {
  const res = await fetch(
    `/api/admin/bans?device_id=${encodeURIComponent(deviceId)}`,
    { method: "DELETE" }
  );
  return {
    ok: res.ok,
    data: (await res.json()) as { ok?: boolean; error?: string },
  };
}

export async function apiCreateSemester(
  code: string,
  label: string,
  displayOrder: number
) {
  const res = await fetch("/api/admin/semesters", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code,
      label,
      is_active: true,
      display_order: displayOrder,
    }),
  });
  return {
    ok: res.ok,
    data: (await res.json()) as { semester?: Semester; error?: string },
  };
}

export async function apiToggleSemester(sem: Semester) {
  const res = await fetch("/api/admin/semesters", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: sem.id,
      code: sem.code,
      label: sem.label,
      is_active: !sem.is_active,
      display_order: sem.display_order,
    }),
  });
  return {
    ok: res.ok,
    data: (await res.json()) as { semester?: Semester; error?: string },
  };
}

export async function apiDeleteSemester(id: string) {
  const res = await fetch(`/api/admin/semesters?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return res.ok;
}

export async function apiCreateModule(
  semesterId: string,
  name: string,
  code: string,
  displayOrder: number
) {
  const res = await fetch("/api/admin/modules", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      semester_id: semesterId,
      name,
      code,
      display_order: displayOrder,
    }),
  });
  return {
    ok: res.ok,
    data: (await res.json()) as { module?: Module; error?: string },
  };
}

export async function apiDeleteModule(id: string) {
  const res = await fetch(`/api/admin/modules?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return res.ok;
}

export async function apiDeleteAnnouncement(id: string) {
  const res = await fetch(`/api/announcements?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return res.ok;
}

export async function apiFetchBugs(filters: {
  status: BugReportStatus;
  source: "all" | BugReportSource;
}) {
  const params = new URLSearchParams({
    status: filters.status,
    source: filters.source,
  });
  const res = await fetch(`/api/admin/bugs?${params.toString()}`, {
    cache: "no-store",
  });
  return {
    ok: res.ok,
    data: (await res.json()) as {
      bugs?: BugReport[];
      openCount?: number;
      error?: string;
    },
  };
}

export async function apiUpdateBugStatus(id: string, status: BugReportStatus) {
  const res = await fetch("/api/admin/bugs", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, status }),
  });
  return {
    ok: res.ok,
    data: (await res.json()) as { bug?: BugReport; error?: string },
  };
}

export async function apiDeleteBug(id: string) {
  const res = await fetch(`/api/admin/bugs?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return {
    ok: res.ok,
    data: (await res.json()) as {
      ok?: boolean;
      deleted_id?: string;
      error?: string;
    },
  };
}
