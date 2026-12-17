import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth-server";
import { verifyOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

const STORAGE_BUCKET = "academic-files";

export async function DELETE(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const { errorResponse } = await requirePermission("can_delete_files");
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const resourceId = searchParams.get("id");
  if (!resourceId) {
    return NextResponse.json(
      { error: "Identifiant du fichier manquant." },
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
            : "SUPABASE_SERVICE_ROLE_KEY manquant.",
      },
      { status: 503 }
    );
  }

  const { data: resource, error: fetchError } = await adminClient
    .from("resources")
    .select("id, storage_path")
    .eq("id", resourceId)
    .maybeSingle();

  if (fetchError) {
    return NextResponse.json(
      { error: "Erreur de recherche du fichier." },
      { status: 500 }
    );
  }

  if (!resource) {
    return NextResponse.json(
      { error: "Ce fichier a déjà été supprimé." },
      { status: 404 }
    );
  }

  if (resource.storage_path) {
    await adminClient.storage
      .from(STORAGE_BUCKET)
      .remove([resource.storage_path]);
  }

  const { error: deleteError } = await adminClient
    .from("resources")
    .delete()
    .eq("id", resourceId);

  if (deleteError) {
    return NextResponse.json(
      { error: "Impossible de supprimer le fichier de la base." },
      { status: 500 }
    );
  }

  revalidatePath("/");

  return NextResponse.json({ ok: true, deleted_id: resourceId });
}
