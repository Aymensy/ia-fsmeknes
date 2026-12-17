import React from "react";
import { redirect } from "next/navigation";
import { ChefPortalClient } from "@/components/ChefPortalClient";
import { ANNOUNCEMENT_SELECT } from "@/lib/announcement-select";
import { getAuthProfile } from "@/lib/auth-server";
import {
  canPostOfficialNotices,
  hasAnyAdminPanelPermission,
} from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import type { Announcement } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ChefPage() {
  const res = await getAuthProfile();
  if (res.status !== 200 || !res.auth) {
    redirect("/admin/login?next=/chef");
  }

  const profile = res.auth.profile;
  if (!canPostOfficialNotices(profile)) {
    const fallback =
      profile.role === "admin" || hasAnyAdminPanelPermission(profile)
        ? "/admin"
        : "/delegate";
    redirect(fallback);
  }

  const supabase = await createClient();
  const { data: announcements } = await supabase
    .from("announcements")
    .select(ANNOUNCEMENT_SELECT)
    .order("is_official", { ascending: false })
    .order("priority", { ascending: false })
    .order("created_at", { ascending: false });

  return (
    <ChefPortalClient
      currentProfile={profile}
      initialAnnouncements={(announcements as Announcement[] | null) ?? []}
    />
  );
}
