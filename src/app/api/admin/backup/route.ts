import { NextResponse } from "next/server";
import { ANNOUNCEMENT_SELECT } from "@/lib/announcement-select";
import { requireAdminOrDeveloper } from "@/lib/auth-server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET() {
  const { auth, errorResponse } = await requireAdminOrDeveloper();
  if (errorResponse) return errorResponse;
  const admin = auth;

  let adminClient;
  try {
    adminClient = getSupabaseAdmin();
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Configuration serveur Supabase incomplète.",
      },
      { status: 503 }
    );
  }

  const [semestersRes, modulesRes, resourcesRes, announcementsRes] =
    await Promise.all([
      adminClient
        .from("semesters")
        .select("id, code, label, is_active, display_order, created_at")
        .order("display_order", { ascending: true }),
      adminClient
        .from("modules")
        .select("id, semester_id, name, code, display_order, created_at")
        .order("display_order", { ascending: true }),
      adminClient
        .from("resources")
        .select(
          "id, module_id, category, title, uploader_name, file_url, storage_path, file_size_bytes, device_id, created_at"
        )
        .order("created_at", { ascending: false }),
      adminClient
        .from("announcements")
        .select(ANNOUNCEMENT_SELECT)
        .order("is_official", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

  if (
    semestersRes.error ||
    modulesRes.error ||
    resourcesRes.error ||
    announcementsRes.error
  ) {
    return NextResponse.json(
      { error: "Erreur lors de l'exportation de la base de données." },
      { status: 500 }
    );
  }

  const semesters = semestersRes.data ?? [];
  const modules = modulesRes.data ?? [];
  const resources = resourcesRes.data ?? [];
  const announcements = announcementsRes.data ?? [];

  const dateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Casablanca",
  }).format(new Date());

  const snapshot = {
    app: "ia-fsmeknes",
    version: 1,
    exported_at: new Date().toISOString(),
    exported_by: admin.email,
    counts: {
      semesters: semesters.length,
      modules: modules.length,
      resources: resources.length,
      announcements: announcements.length,
    },
    data: {
      semesters,
      modules,
      resources,
      announcements,
    },
  };

  return new NextResponse(JSON.stringify(snapshot, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="ia-fsmeknes-backup-${dateStr}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
