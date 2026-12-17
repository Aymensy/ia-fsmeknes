import React from "react";
import { redirect } from "next/navigation";
import { DelegateAnnouncementsClient } from "@/components/DelegateAnnouncementsClient";
import { ANNOUNCEMENT_SELECT } from "@/lib/announcement-select";
import { getAuthProfile } from "@/lib/auth-server";
import { createClient } from "@/lib/supabase/server";
import type { Announcement } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function DelegatePage() {
  const res = await getAuthProfile();
  if (res.status !== 200 || !res.auth) {
    redirect("/admin/login");
  }

  if (res.auth.profile.role === "chef") {
    redirect("/chef");
  }

  const supabase = await createClient();
  const { data: announcements } = await supabase
    .from("announcements")
    .select(ANNOUNCEMENT_SELECT)
    .order("is_official", { ascending: false })
    .order("priority", { ascending: false })
    .order("created_at", { ascending: false });

  return (
    <DelegateAnnouncementsClient
      currentProfile={res.auth.profile}
      initialAnnouncements={(announcements as Announcement[] | null) ?? []}
    />
  );
}
