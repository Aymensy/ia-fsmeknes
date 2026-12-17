import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { extractClientIpAndSubnet, verifyOrigin } from "@/lib/security";
import {
  checkDeviceBanAndRateLimit,
  checkDuplicateHash,
  isAuthenticatedStaffRequest,
  recordUploadActivityLog,
  safeRemoveUnreferencedObject,
  STORAGE_BUCKET,
  verifyUploadedPdfObject,
  verifyUploadTicket,
} from "@/lib/upload-server";
import { uploadCompleteSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine de requête non autorisée." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Corps de requête JSON invalide." },
      { status: 400 }
    );
  }

  const parsed = uploadCompleteSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Données invalides.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const ticket = verifyUploadTicket(parsed.data.upload_ticket);
  if (!ticket) {
    return NextResponse.json(
      {
        error:
          "Autorisation de transfert invalide ou expirée. Veuillez réessayer.",
      },
      { status: 403 }
    );
  }

  if (
    parsed.data.path !== ticket.path ||
    parsed.data.sha256 !== ticket.sha256
  ) {
    return NextResponse.json(
      {
        error:
          "Les métadonnées de finalisation ne correspondent pas à la session d'envoi.",
      },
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

  // Replay guard: reject duplicate completion without touching the published Storage object
  const { data: existingByPath, error: pathLookupError } = await adminClient
    .from("resources")
    .select("id")
    .eq("storage_path", ticket.path)
    .maybeSingle();

  if (pathLookupError) {
    return NextResponse.json(
      { error: "Erreur lors de la vérification du transfert." },
      { status: 500 }
    );
  }

  if (existingByPath) {
    return NextResponse.json(
      { error: "Ce transfert a déjà été finalisé." },
      { status: 409 }
    );
  }

  const isStaff = await isAuthenticatedStaffRequest(request);
  const { ip, subnet } = extractClientIpAndSubnet(request);

  // Re-check device ban & rate limit before committing (rate limit bypassed for authenticated staff)
  const gateError = await checkDeviceBanAndRateLimit(
    adminClient,
    ticket.device_id,
    subnet,
    { bypassRateLimit: isStaff }
  );
  if (gateError) {
    await safeRemoveUnreferencedObject(adminClient, ticket.path);
    return gateError;
  }

  // Re-check SHA-256 deduplication in case another upload committed concurrently
  const duplicateError = await checkDuplicateHash(adminClient, ticket.sha256);
  if (duplicateError) {
    await safeRemoveUnreferencedObject(adminClient, ticket.path);
    return duplicateError;
  }

  // Verify the uploaded object in Supabase Storage (existence, size, MIME, %PDF- & %%EOF)
  const verification = await verifyUploadedPdfObject(
    adminClient,
    ticket.path,
    ticket.file_size
  );
  if (!verification.ok) {
    return NextResponse.json(
      { error: verification.error },
      { status: verification.status }
    );
  }

  const {
    data: { publicUrl },
  } = adminClient.storage.from(STORAGE_BUCKET).getPublicUrl(ticket.path);

  // Insert Resource Row (clean up unreferenced Storage object on DB error)
  const { data: insertedResource, error: insertError } = await adminClient
    .from("resources")
    .insert({
      module_id: ticket.module_id,
      category: ticket.category,
      title: ticket.title,
      uploader_name: ticket.uploader_name,
      file_url: publicUrl,
      storage_path: ticket.path,
      file_size_bytes: verification.actualSize,
      file_hash: ticket.sha256,
      device_id: ticket.device_id,
    })
    .select(
      "id, module_id, category, title, uploader_name, file_url, storage_path, file_size_bytes, created_at"
    )
    .single();

  if (insertError || !insertedResource) {
    await safeRemoveUnreferencedObject(adminClient, ticket.path);
    if (insertError?.code === "23505") {
      return NextResponse.json(
        { error: "Ce document a déjà été partagé sur la plateforme." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Impossible d'enregistrer la ressource." },
      { status: 500 }
    );
  }

  await recordUploadActivityLog(adminClient, request, {
    resourceId: insertedResource.id,
    title: ticket.title,
    semesterCode: ticket.semester_code,
    moduleName: ticket.module_name,
    category: ticket.category,
    deviceId: ticket.device_id,
    ip,
    subnet,
  });

  revalidatePath("/");

  return NextResponse.json({ resource: insertedResource }, { status: 201 });
}
