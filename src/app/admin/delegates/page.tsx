import React from "react";
import { redirect } from "next/navigation";
import { DelegatesManagerClient } from "@/components/admin/DelegatesManagerClient";
import { getAuthProfile } from "@/lib/auth-server";
import { isDeveloper, normalizePermissions } from "@/lib/permissions";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { UserProfile, UserRole } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminDelegatesPage() {
  const res = await getAuthProfile();
  if (res.status !== 200 || !res.auth) {
    redirect("/admin/login?next=/admin/delegates");
  }

  if (!isDeveloper(res.auth.profile)) {
    const fallback =
      res.auth.profile.role === "admin"
        ? "/admin"
        : res.auth.profile.role === "chef"
          ? "/chef"
          : "/delegate";
    redirect(fallback);
  }

  const adminClient = getSupabaseAdmin();
  const { data: rows } = await adminClient
    .from("profiles")
    .select("id, email, role, display_name, custom_title, permissions, created_at")
    .order("created_at", { ascending: true });

  const initialProfiles: UserProfile[] = (rows ?? []).map((r) => ({
    id: r.id as string,
    email: r.email as string,
    role: r.role as UserRole,
    display_name: (r.display_name as string | null) ?? null,
    custom_title: (r.custom_title as string | null) ?? null,
    permissions: normalizePermissions(r.permissions),
    created_at: r.created_at as string,
  }));

  return (
    <DelegatesManagerClient
      currentProfile={res.auth.profile}
      initialProfiles={initialProfiles}
    />
  );
}
