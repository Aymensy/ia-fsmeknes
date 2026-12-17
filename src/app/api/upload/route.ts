import crypto from "crypto";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  extractClientIpAndSubnet,
  verifyOrigin,
  verifyPdfMagicBytes,
} from "@/lib/security";
import {
  buildStorageObjectKey,
  checkDeviceBanAndRateLimit,
  checkDuplicateHash,
  checkStaffOrTurnstile,
  isAuthenticatedStaffRequest,
  lookupModuleWithSemester,
  MAX_PDF_BYTES,
  recordUploadActivityLog,
  safeRemoveUnreferencedObject,
  STORAGE_BUCKET,
  verifyTimingTrap,
} from "@/lib/upload-server";
import { uploadFieldsSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine de requête non autorisée." },
      { status: 403 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Corps de requête invalide." },
      { status: 400 }
    );
  }

  // 1. Silent Honeypot Trap
  const honeypot = formData.get("website_url");
  if (typeof honeypot === "string" && honeypot.trim().length > 0) {
    return NextResponse.json({ ok: true, silent: true }, { status: 200 });
  }

  // 2. Timing Trap (reject < 1.5s automated submissions)
  const timingError = verifyTimingTrap(formData.get("form_opened_at"));
  if (timingError) return timingError;

  // 3. Zod Validation + HTML/Control Character Sanitization
  const parsed = uploadFieldsSchema.safeParse({
    module_id: formData.get("module_id"),
    category: formData.get("category"),
    title: formData.get("title"),
    uploader_name: formData.get("uploader_name") ?? "",
    device_id: formData.get("device_id"),
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Données invalides.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const { module_id, category, title, uploader_name, device_id } = parsed.data;

  // 4. File Size + Server-Side Binary PDF Magic-Bytes Verification
  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return NextResponse.json(
      { error: "Aucun fichier PDF fourni." },
      { status: 400 }
    );
  }

  if (fileEntry.size <= 0 || fileEntry.size > MAX_PDF_BYTES) {
    return NextResponse.json(
      { error: "La taille du PDF doit être comprise entre 1 octet et 15 Mo." },
      { status: 400 }
    );
  }

  const arrayBuffer = await fileEntry.arrayBuffer();
  const pdfBuffer = new Uint8Array(arrayBuffer);

  if (!verifyPdfMagicBytes(pdfBuffer)) {
    return NextResponse.json(
      {
        error:
          "Fichier rejeté : signature binaire PDF (%PDF-) invalide ou corrompue.",
      },
      { status: 400 }
    );
  }

  // 5. Cloudflare Turnstile Server Verification (enforced when configured, bypassed for staff)
  const isStaff = await isAuthenticatedStaffRequest(request);
  const { ip, subnet } = extractClientIpAndSubnet(request);
  const turnstileToken = formData.get("cf_turnstile_response");
  const turnstileError = await checkStaffOrTurnstile(
    request,
    typeof turnstileToken === "string" ? turnstileToken : null,
    ip,
    isStaff
  );
  if (turnstileError) return turnstileError;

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

  // 6. Device Ban Gate + Rate Limiting (rate limit bypassed for authenticated staff)
  const gateError = await checkDeviceBanAndRateLimit(
    adminClient,
    device_id,
    subnet,
    { bypassRateLimit: isStaff }
  );
  if (gateError) return gateError;

  // 7. Authoritative Module + Semester Lookup
  const moduleLookup = await lookupModuleWithSemester(adminClient, module_id);
  if (moduleLookup.errorResponse) return moduleLookup.errorResponse;
  const { moduleRow, semesterCode } = moduleLookup;

  // 8. Authoritative SHA-256 Deduplication
  const fileHash = crypto.createHash("sha256").update(pdfBuffer).digest("hex");
  const duplicateError = await checkDuplicateHash(adminClient, fileHash);
  if (duplicateError) return duplicateError;

  // 9. Upload Validated PDF Buffer to Supabase Storage
  const objectKey = buildStorageObjectKey(
    semesterCode,
    moduleRow.code,
    category,
    title
  );

  const { error: storageError } = await adminClient.storage
    .from(STORAGE_BUCKET)
    .upload(objectKey, pdfBuffer, {
      contentType: "application/pdf",
      upsert: false,
    });

  if (storageError) {
    return NextResponse.json(
      { error: "Échec du stockage du fichier PDF." },
      { status: 500 }
    );
  }

  const {
    data: { publicUrl },
  } = adminClient.storage.from(STORAGE_BUCKET).getPublicUrl(objectKey);

  // 10. Insert Resource Row (rollback unreferenced Storage object on DB error)
  const { data: insertedResource, error: insertError } = await adminClient
    .from("resources")
    .insert({
      module_id,
      category,
      title,
      uploader_name,
      file_url: publicUrl,
      storage_path: objectKey,
      file_size_bytes: pdfBuffer.byteLength,
      file_hash: fileHash,
      device_id,
    })
    .select(
      "id, module_id, category, title, uploader_name, file_url, storage_path, file_size_bytes, created_at"
    )
    .single();

  if (insertError || !insertedResource) {
    await safeRemoveUnreferencedObject(adminClient, objectKey);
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

  // 11. Silently Record Audit Log
  await recordUploadActivityLog(adminClient, request, {
    resourceId: insertedResource.id,
    title,
    semesterCode,
    moduleName: moduleRow.name,
    category,
    deviceId: device_id,
    ip,
    subnet,
  });

  revalidatePath("/");

  return NextResponse.json({ resource: insertedResource }, { status: 201 });
}
