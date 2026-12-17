import { NextResponse } from "next/server";
import {
  can,
  canPostOfficialNotices,
  isAdminOrDeveloper,
  isDeveloper,
  normalizePermissions,
} from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import type { PermissionKey, UserProfile, UserRole } from "@/lib/types";

export interface AuthenticatedStaff {
  userId: string;
  email: string;
  profile: UserProfile;
}

export async function getAuthProfile(): Promise<
  | { status: 200; auth: AuthenticatedStaff }
  | { status: 401 | 403; auth: null }
> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { status: 401, auth: null };
  }

  const { data: row, error: profileError } = await supabase
    .from("profiles")
    .select("id, email, role, display_name, custom_title, permissions, created_at")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !row) {
    return { status: 403, auth: null };
  }

  const role = row.role as UserRole;
  if (
    role !== "developer" &&
    role !== "admin" &&
    role !== "chef" &&
    role !== "delegate"
  ) {
    return { status: 403, auth: null };
  }

  const profile: UserProfile = {
    id: row.id,
    email: row.email,
    role,
    display_name: (row.display_name as string | null) ?? null,
    custom_title: (row.custom_title as string | null) ?? null,
    permissions: normalizePermissions(row.permissions),
    created_at: row.created_at,
  };

  return {
    status: 200,
    auth: {
      userId: user.id,
      email: user.email ?? row.email,
      profile,
    },
  };
}

export async function requirePermission(key: PermissionKey): Promise<
  | { auth: AuthenticatedStaff; errorResponse: null }
  | { auth: null; errorResponse: NextResponse }
> {
  const res = await getAuthProfile();
  if (res.status === 401 || !res.auth) {
    return {
      auth: null,
      errorResponse: NextResponse.json(
        { error: res.status === 401 ? "Authentification requise." : "Accès refusé." },
        { status: res.status === 401 ? 401 : 403 }
      ),
    };
  }

  if (!can(res.auth.profile, key)) {
    return {
      auth: null,
      errorResponse: NextResponse.json(
        { error: "Permission insuffisante pour cette action." },
        { status: 403 }
      ),
    };
  }

  return { auth: res.auth, errorResponse: null };
}

export async function requireDeveloper(): Promise<
  | { auth: AuthenticatedStaff; errorResponse: null }
  | { auth: null; errorResponse: NextResponse }
> {
  const res = await getAuthProfile();
  if (res.status === 401 || !res.auth) {
    return {
      auth: null,
      errorResponse: NextResponse.json(
        { error: res.status === 401 ? "Authentification requise." : "Accès refusé." },
        { status: res.status === 401 ? 401 : 403 }
      ),
    };
  }

  if (!isDeveloper(res.auth.profile)) {
    return {
      auth: null,
      errorResponse: NextResponse.json(
        { error: "Accès réservé au développeur." },
        { status: 403 }
      ),
    };
  }

  return { auth: res.auth, errorResponse: null };
}

export async function requireAdminOrDeveloper(): Promise<
  | { auth: AuthenticatedStaff; errorResponse: null }
  | { auth: null; errorResponse: NextResponse }
> {
  const res = await getAuthProfile();
  if (res.status === 401 || !res.auth) {
    return {
      auth: null,
      errorResponse: NextResponse.json(
        { error: res.status === 401 ? "Authentification requise." : "Accès refusé." },
        { status: res.status === 401 ? 401 : 403 }
      ),
    };
  }

  if (!isAdminOrDeveloper(res.auth.profile)) {
    return {
      auth: null,
      errorResponse: NextResponse.json(
        { error: "Accès réservé à l'administration." },
        { status: 403 }
      ),
    };
  }

  return { auth: res.auth, errorResponse: null };
}

export async function requireChefOrDeveloper(): Promise<
  | { auth: AuthenticatedStaff; errorResponse: null }
  | { auth: null; errorResponse: NextResponse }
> {
  const res = await getAuthProfile();
  if (res.status === 401 || !res.auth) {
    return {
      auth: null,
      errorResponse: NextResponse.json(
        { error: res.status === 401 ? "Authentification requise." : "Accès refusé." },
        { status: res.status === 401 ? 401 : 403 }
      ),
    };
  }

  if (!canPostOfficialNotices(res.auth.profile)) {
    return {
      auth: null,
      errorResponse: NextResponse.json(
        { error: "Accès réservé au Chef de Département." },
        { status: 403 }
      ),
    };
  }

  return { auth: res.auth, errorResponse: null };
}
