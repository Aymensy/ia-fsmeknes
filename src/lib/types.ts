export type ResourceCategory = "Cours" | "TD" | "Exercices" | "Examens";

export type UserRole = "developer" | "admin" | "chef" | "delegate";

export type PermissionKey =
  | "can_post_announcements"
  | "can_delete_own_announcements"
  | "can_delete_any_announcement"
  | "can_delete_files"
  | "can_ban_devices"
  | "can_manage_modules";

export type DelegatePermissions = Record<PermissionKey, boolean>;

export type AnnouncementPriority = "normal" | "urgent";

export interface Semester {
  id: string;
  code: string;
  label: string;
  is_active: boolean;
  display_order: number;
  created_at: string;
}

export interface Module {
  id: string;
  semester_id: string;
  name: string;
  code: string;
  display_order: number;
  created_at: string;
}

/** Public representation — NEVER includes device_id */
export interface PublicResource {
  id: string;
  module_id: string;
  category: ResourceCategory;
  title: string;
  uploader_name: string;
  file_url: string;
  storage_path: string;
  file_size_bytes: number;
  created_at: string;
}

export interface AdminResource extends PublicResource {
  device_id: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  priority: AnnouncementPriority;
  is_official: boolean;
  expires_at: string | null;
  author_id: string | null;
  author_name: string | null;
  author_badge: string | null;
  image_url: string | null;
  image_storage_path: string | null;
  audio_url: string | null;
  audio_storage_path: string | null;
  audio_duration_seconds: number | null;
  created_at: string;
}

export type ReactionType = "seen" | "helpful" | "heart";

export interface ReactionCounts {
  seen: number;
  helpful: number;
  heart: number;
}

export type AnnouncementReactionsMap = Record<string, ReactionCounts>;

export type UserReactionsMap = Record<string, ReactionType[]>;

export interface ActivityLog {
  id: string;
  resource_id: string | null;
  file_name: string;
  semester_code: string;
  module_name: string;
  category: ResourceCategory;
  device_id: string;
  user_agent: string | null;
  ip_address: string | null;
  ip_subnet: string | null;
  created_at: string;
  resource_exists?: boolean;
}

export interface BannedDevice {
  device_id: string;
  reason: string;
  banned_by: string | null;
  created_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  role: UserRole;
  display_name: string | null;
  custom_title: string | null;
  permissions: DelegatePermissions;
  created_at: string;
}

export interface StorageUsageStats {
  total_bytes: number;
  object_count: number;
  academic_files_bytes: number;
  academic_files_count: number;
  announcement_media_bytes: number;
  announcement_media_count: number;
}

export interface SiteCountdown {
  id: number;
  is_enabled: boolean;
  title: string;
  target_at: string;
  updated_at: string;
}

export type BugReportSource = "auto" | "manual";

export type BugReportStatus = "open" | "resolved" | "ignored";

export type BugReportCategory =
  | "runtime_error"
  | "render_error"
  | "api_error"
  | "pdf_broken"
  | "wrong_category"
  | "ui_bug"
  | "upload_issue"
  | "other";

export type ManualBugCategory =
  | "pdf_broken"
  | "wrong_category"
  | "ui_bug"
  | "upload_issue"
  | "other";

export interface BugReport {
  id: string;
  source: BugReportSource;
  status: BugReportStatus;
  category: BugReportCategory;
  message: string;
  stack_trace: string | null;
  page_url: string;
  user_agent: string | null;
  viewport: string | null;
  context: Record<string, unknown> | null;
  fingerprint: string;
  occurrence_count: number;
  last_seen_at: string;
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
}
