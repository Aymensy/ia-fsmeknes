import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth-server";
import { can } from "@/lib/permissions";
import { verifyOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { banDeviceSchema, deviceIdSchema } from "@/lib/validation";

const STORAGE_BUCKET = "academic-files";

export async function GET() {
  const { errorResponse } = await requirePermission("can_ban_devices");
  if (errorResponse) return errorResponse;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("banned_devices")
    .select("device_id, reason, banned_by, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: "Impossible de charger les appareils bannis." },
      { status: 500 }
    );
  }

  return NextResponse.json({ bans: data ?? [] });
}

export async function POST(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const { auth, errorResponse } = await requirePermission("can_ban_devices");
  if (errorResponse) return errorResponse;
  const admin = auth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const parsed = banDeviceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const { device_id, reason, purge_files } = parsed.data;
  if (purge_files && !can(admin.profile, "can_delete_files")) {
    return NextResponse.json(
      { error: "Permission can_delete_files requise pour purger les fichiers." },
      { status: 403 }
    );
  }
  const supabase = await createClient();

  const { data: banRecord, error: banError } = await supabase
    .from("banned_devices")
    .upsert(
      {
        device_id,
        reason,
        banned_by: admin.userId,
      },
      { onConflict: "device_id" }
    )
    .select("device_id, reason, banned_by, created_at")
    .single();

  if (banError) {
    return NextResponse.json(
      { error: "Impossible de bannir cet appareil." },
      { status: 500 }
    );
  }

  let purgedCount = 0;

  if (purge_files) {
    let adminClient;
    try {
      adminClient = getSupabaseAdmin();
    } catch {
      return NextResponse.json(
        {
          ban: banRecord,
          purged_count: 0,
          warning:
            "Appareil banni, mais SUPABASE_SERVICE_ROLE_KEY manque pour purger le stockage.",
        },
        { status: 200 }
      );
    }

    const { data: deviceResources } = await adminClient
      .from("resources")
      .select("id, storage_path")
      .eq("device_id", device_id);

    if (deviceResources && deviceResources.length > 0) {
      const storagePaths = deviceResources
        .map((r) => r.storage_path)
        .filter((p): p is string => Boolean(p));

      if (storagePaths.length > 0) {
        await adminClient.storage.from(STORAGE_BUCKET).remove(storagePaths);
      }

      const { error: purgeErr } = await adminClient
        .from("resources")
        .delete()
        .eq("device_id", device_id);

      if (!purgeErr) {
        purgedCount = deviceResources.length;
        revalidatePath("/");
      }
    }
  }

  return NextResponse.json({
    ban: banRecord,
    purged_count: purgedCount,
  });
}

export async function DELETE(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const { errorResponse } = await requirePermission("can_ban_devices");
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const parsedId = deviceIdSchema.safeParse(searchParams.get("device_id"));

  if (!parsedId.success) {
    return NextResponse.json(
      { error: "Device ID invalide." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("banned_devices")
    .delete()
    .eq("device_id", parsedId.data);

  if (error) {
    return NextResponse.json(
      { error: "Impossible de débannir cet appareil." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, unbanned_device_id: parsedId.data });
}
