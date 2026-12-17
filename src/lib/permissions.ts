import type {
  Announcement,
  DelegatePermissions,
  PermissionKey,
  UserProfile,
} from "@/lib/types";

export const PERMISSION_KEYS = [
  "can_post_announcements",
  "can_delete_own_announcements",
  "can_delete_any_announcement",
  "can_delete_files",
  "can_ban_devices",
  "can_manage_modules",
] as const;

export const DEFAULT_DELEGATE_PERMISSIONS: DelegatePermissions = {
  can_post_announcements: true,
  can_delete_own_announcements: true,
  can_delete_any_announcement: false,
  can_delete_files: false,
  can_ban_devices: false,
  can_manage_modules: false,
};

export const PERMISSION_META: Record<
  PermissionKey,
  { label: string; description: string }
> = {
  can_post_announcements: {
    label: "Publier des annonces",
    description: "Créer des annonces texte, photo et audio pour la promo",
  },
  can_delete_own_announcements: {
    label: "Supprimer ses propres annonces",
    description: "Retirer uniquement les annonces publiées par ce compte",
  },
  can_delete_any_announcement: {
    label: "Supprimer toute annonce",
    description: "Modérer ou supprimer les annonces de tout le staff",
  },
  can_delete_files: {
    label: "Supprimer des fichiers PDF",
    description: "Consulter les journaux et supprimer des ressources PDF",
  },
  can_ban_devices: {
    label: "Bannir des appareils",
    description: "Consulter les journaux et bloquer/débloquer un Device ID",
  },
  can_manage_modules: {
    label: "Gérer semestres & modules",
    description: "Créer, masquer ou supprimer des semestres et modules",
  },
};

export function normalizePermissions(raw: unknown): DelegatePermissions {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  return {
    can_post_announcements:
      typeof obj.can_post_announcements === "boolean"
        ? obj.can_post_announcements
        : DEFAULT_DELEGATE_PERMISSIONS.can_post_announcements,
    can_delete_own_announcements:
      typeof obj.can_delete_own_announcements === "boolean"
        ? obj.can_delete_own_announcements
        : DEFAULT_DELEGATE_PERMISSIONS.can_delete_own_announcements,
    can_delete_any_announcement:
      typeof obj.can_delete_any_announcement === "boolean"
        ? obj.can_delete_any_announcement
        : DEFAULT_DELEGATE_PERMISSIONS.can_delete_any_announcement,
    can_delete_files:
      typeof obj.can_delete_files === "boolean"
        ? obj.can_delete_files
        : DEFAULT_DELEGATE_PERMISSIONS.can_delete_files,
    can_ban_devices:
      typeof obj.can_ban_devices === "boolean"
        ? obj.can_ban_devices
        : DEFAULT_DELEGATE_PERMISSIONS.can_ban_devices,
    can_manage_modules:
      typeof obj.can_manage_modules === "boolean"
        ? obj.can_manage_modules
        : DEFAULT_DELEGATE_PERMISSIONS.can_manage_modules,
  };
}

export function isDeveloper(
  profile: Pick<UserProfile, "role"> | null | undefined
): boolean {
  return profile?.role === "developer";
}

export function isChef(
  profile: Pick<UserProfile, "role"> | null | undefined
): boolean {
  return profile?.role === "chef";
}

export function isAdminOrDeveloper(
  profile: Pick<UserProfile, "role"> | null | undefined
): boolean {
  return profile?.role === "developer" || profile?.role === "admin";
}

export function canPostOfficialNotices(
  profile: Pick<UserProfile, "role"> | null | undefined
): boolean {
  return profile?.role === "developer" || profile?.role === "chef";
}

export function canManageOfficialAnnouncement(
  profile: Pick<UserProfile, "id" | "role"> | null | undefined,
  authorId: string | null | undefined
): boolean {
  if (!profile) return false;
  if (profile.role === "developer") return true;
  return profile.role === "chef" && Boolean(authorId) && authorId === profile.id;
}

export function canEditAnnouncement(
  profile: Pick<UserProfile, "id" | "role" | "permissions"> | null | undefined,
  ann: Pick<Announcement, "is_official" | "author_id">
): boolean {
  if (!profile) return false;
  if (ann.is_official) {
    return canManageOfficialAnnouncement(profile, ann.author_id);
  }
  return (
    can(profile, "can_delete_any_announcement") ||
    (ann.author_id === profile.id && can(profile, "can_post_announcements"))
  );
}

export function can(
  profile: Pick<UserProfile, "role" | "permissions"> | null | undefined,
  key: PermissionKey
): boolean {
  if (!profile) return false;
  if (profile.role === "developer" || profile.role === "admin") {
    return true;
  }
  if (profile.role === "chef") {
    return (
      key === "can_post_announcements" ||
      key === "can_delete_own_announcements"
    );
  }
  if (profile.role === "delegate") {
    return profile.permissions?.[key] === true;
  }
  return false;
}

export function hasAnyAdminPanelPermission(
  profile: Pick<UserProfile, "role" | "permissions"> | null | undefined
): boolean {
  if (!profile) return false;
  if (profile.role === "developer" || profile.role === "admin") return true;
  if (profile.role === "chef") return false;
  return (
    can(profile, "can_delete_files") ||
    can(profile, "can_ban_devices") ||
    can(profile, "can_manage_modules")
  );
}
