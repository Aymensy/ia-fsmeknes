import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdminOrDeveloper } from "@/lib/auth-server";
import { verifyOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { siteCountdownSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

const COUNTDOWN_SELECT = "id, is_enabled, title, target_at, updated_at";

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_countdown")
    .select(COUNTDOWN_SELECT)
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Impossible de charger le compte à rebours." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { countdown: data ?? null },
    { headers: NO_STORE_HEADERS }
  );
}

export async function PATCH(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine non autorisée." },
      { status: 403 }
    );
  }

  const { errorResponse } = await requireAdminOrDeveloper();
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const parsed = siteCountdownSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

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

  const normalizedTarget = new Date(parsed.data.target_at).toISOString();

  const { data, error } = await adminClient
    .from("site_countdown")
    .upsert(
      {
        id: 1,
        is_enabled: parsed.data.is_enabled,
        title: parsed.data.title,
        target_at: normalizedTarget,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    )
    .select(COUNTDOWN_SELECT)
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: "Impossible d'enregistrer le compte à rebours." },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/admin");

  return NextResponse.json(
    { countdown: data },
    { headers: NO_STORE_HEADERS }
  );
}
