import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireDeveloper } from "@/lib/auth-server";
import { normalizePermissions } from "@/lib/permissions";
import { verifyOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { UserProfile, UserRole } from "@/lib/types";
import { updateDelegateProfileSchema } from "@/lib/validation";

export async function GET() {
  const { errorResponse } = await requireDeveloper();
  if (errorResponse) return errorResponse;

  const adminClient = getSupabaseAdmin();
  const { data: rows, error } = await adminClient
    .from("profiles")
    .select("id, email, role, display_name, custom_title, permissions, created_at")
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json(
      { error: "Impossible de charger les comptes staff." },
      { status: 500 }
    );
  }

  const profiles: UserProfile[] = (rows ?? []).map((r) => ({
    id: r.id as string,
    email: r.email as string,
    role: r.role as UserRole,
    display_name: (r.display_name as string | null) ?? null,
    custom_title: (r.custom_title as string | null) ?? null,
    permissions: normalizePermissions(r.permissions),
    created_at: r.created_at as string,
  }));

  const developerCount = profiles.filter((p) => p.role === "developer").length;

  return NextResponse.json({ profiles, developerCount });
}

export async function PATCH(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine non autorisée." },
      { status: 403 }
    );
  }

  const { errorResponse } = await requireDeveloper();
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const parsed = updateDelegateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const { id, role, display_name, custom_title, permissions } = parsed.data;
  const adminClient = getSupabaseAdmin();

  const { data: target, error: targetErr } = await adminClient
    .from("profiles")
    .select("id, role, permissions")
    .eq("id", id)
    .maybeSingle();

  if (targetErr || !target) {
    return NextResponse.json(
      { error: "Profil introuvable." },
      { status: 404 }
    );
  }

  if (target.role === "developer" && role && role !== "developer") {
    const { count: devCount } = await adminClient
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "developer");

    if ((devCount ?? 0) <= 1) {
      return NextResponse.json(
        { error: "Impossible de rétrograder le dernier développeur." },
        { status: 400 }
      );
    }
  }

  const updatePayload: {
    role?: UserRole;
    display_name?: string | null;
    custom_title?: string | null;
    permissions?: Record<string, boolean>;
  } = {};
  if (role !== undefined) updatePayload.role = role;
  if (display_name !== undefined) updatePayload.display_name = display_name;
  if (custom_title !== undefined) updatePayload.custom_title = custom_title;
  if (permissions !== undefined) updatePayload.permissions = permissions;

  const { data: updated, error: updateErr } = await adminClient
    .from("profiles")
    .update(updatePayload)
    .eq("id", id)
    .select("id, email, role, display_name, custom_title, permissions, created_at")
    .single();

  if (updateErr || !updated) {
    return NextResponse.json(
      { error: updateErr?.message ?? "Échec de mise à jour du profil." },
      { status: 400 }
    );
  }

  revalidatePath("/admin/delegates");
  revalidatePath("/chef");

  return NextResponse.json({
    profile: {
      ...(updated as Omit<UserProfile, "permissions" | "display_name" | "custom_title">),
      display_name: (updated.display_name as string | null) ?? null,
      custom_title: (updated.custom_title as string | null) ?? null,
      permissions: normalizePermissions(updated.permissions),
    },
  });
}
