import React from "react";
import { ChefHomeRedirect } from "@/components/ChefHomeRedirect";
import { ResourceHub } from "@/components/ResourceHub";
import {
  ANNOUNCEMENT_SELECT,
  activeAnnouncementsFilter,
} from "@/lib/announcement-select";
import { createClient } from "@/lib/supabase/server";
import type {
  Announcement,
  AnnouncementReactionsMap,
  Module,
  PublicResource,
  ReactionType,
  Semester,
  SiteCountdown,
} from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function HomePage() {
  const supabase = await createClient();

  const [
    { data: semesters },
    { data: modules },
    { data: resources },
    { data: announcements },
    { data: reactions },
    countdownRes,
  ] = await Promise.all([
    supabase
      .from("semesters")
      .select("id, code, label, is_active, display_order, created_at")
      .order("display_order", { ascending: true }),
    supabase
      .from("modules")
      .select("id, semester_id, name, code, display_order, created_at")
      .order("display_order", { ascending: true }),
    // Explicitly omit device_id from all public queries
    supabase
      .from("resources")
      .select(
        "id, module_id, category, title, uploader_name, file_url, storage_path, file_size_bytes, created_at"
      )
      .order("created_at", { ascending: false }),
    supabase
      .from("announcements")
      .select(ANNOUNCEMENT_SELECT)
      .or(activeAnnouncementsFilter())
      .order("is_official", { ascending: false })
      .order("priority", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("announcement_reactions")
      .select("announcement_id, reaction_type")
      .limit(10000),
    supabase
      .from("site_countdown")
      .select("id, is_enabled, title, target_at, updated_at")
      .eq("id", 1)
      .maybeSingle(),
  ]);

  const initialReactionCounts: AnnouncementReactionsMap = {};
  for (const row of (reactions ?? []) as Array<{
    announcement_id: string;
    reaction_type: ReactionType;
  }>) {
    const entry = (initialReactionCounts[row.announcement_id] ??= {
      seen: 0,
      helpful: 0,
      heart: 0,
    });
    if (row.reaction_type in entry) {
      entry[row.reaction_type]++;
    }
  }

  const initialCountdown =
    !countdownRes.error && countdownRes.data
      ? (countdownRes.data as SiteCountdown)
      : null;

  return (
    <>
      <ChefHomeRedirect />
      <ResourceHub
        semesters={(semesters as Semester[] | null) ?? []}
        modules={(modules as Module[] | null) ?? []}
        initialResources={(resources as PublicResource[] | null) ?? []}
        announcements={(announcements as Announcement[] | null) ?? []}
        initialReactionCounts={initialReactionCounts}
        initialCountdown={initialCountdown}
        generatedAt={new Date().toISOString()}
      />
    </>
  );
}
