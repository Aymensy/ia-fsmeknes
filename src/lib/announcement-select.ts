export const ANNOUNCEMENT_SELECT =
  "id, title, content, priority, is_official, expires_at, author_id, author_name, author_badge, image_url, image_storage_path, audio_url, audio_storage_path, audio_duration_seconds, created_at";

/** PostgREST `.or()` filter keeping only non-expired announcements (public/student views). */
export function activeAnnouncementsFilter(
  nowIso: string = new Date().toISOString()
): string {
  return `expires_at.is.null,expires_at.gt."${nowIso}"`;
}
