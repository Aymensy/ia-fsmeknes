import { NextResponse } from "next/server";
import { getAuthProfile } from "@/lib/auth-server";
import { can } from "@/lib/permissions";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const res = await getAuthProfile();
  if (res.status !== 200 || !res.auth) {
    return NextResponse.json(
      { error: res.status === 401 ? "Authentification requise." : "Accès refusé." },
      { status: res.status }
    );
  }
  if (
    !can(res.auth.profile, "can_delete_files") &&
    !can(res.auth.profile, "can_ban_devices")
  ) {
    return NextResponse.json(
      { error: "Permission insuffisante pour consulter les journaux." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const deviceFilter = searchParams.get("device_id")?.trim();

  const supabase = await createClient();
  let query = supabase
    .from("activity_logs")
    .select(
      "id, resource_id, file_name, semester_code, module_name, category, device_id, user_agent, ip_address, ip_subnet, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (deviceFilter) {
    query = query.eq("device_id", deviceFilter);
  }

  const { data: logs, error } = await query;

  if (error) {
    return NextResponse.json(
      { error: "Impossible de charger les journaux d'activité." },
      { status: 500 }
    );
  }

  const resourceIds = (logs ?? [])
    .map((l) => l.resource_id)
    .filter((id): id is string => Boolean(id));

  let existingIds = new Set<string>();
  if (resourceIds.length > 0) {
    const reader = process.env.SUPABASE_SERVICE_ROLE_KEY
      ? getSupabaseAdmin()
      : supabase;
    const { data: existingResources } = await reader
      .from("resources")
      .select("id")
      .in("id", resourceIds);
    existingIds = new Set((existingResources ?? []).map((r) => r.id));
  }

  const enriched = (logs ?? []).map((log) => ({
    ...log,
    resource_exists: log.resource_id ? existingIds.has(log.resource_id) : false,
  }));

  return NextResponse.json({ logs: enriched });
}
