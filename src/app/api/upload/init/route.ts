import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { extractClientIpAndSubnet, verifyOrigin } from "@/lib/security";
import {
  buildStorageObjectKey,
  checkDeviceBanAndRateLimit,
  checkDuplicateHash,
  checkStaffOrTurnstile,
  isAuthenticatedStaffRequest,
  lookupModuleWithSemester,
  signUploadTicket,
  STORAGE_BUCKET,
  UPLOAD_TICKET_TTL_MS,
  verifyTimingTrap,
} from "@/lib/upload-server";
import { uploadInitSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine de requête non autorisée." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    const raw = await request.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return NextResponse.json(
        { error: "Corps de requête JSON invalide." },
        { status: 400 }
      );
    }
    body = raw as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Corps de requête JSON invalide." },
      { status: 400 }
    );
  }

  // 1. Silent Honeypot Trap
  if (typeof body.website_url === "string" && body.website_url.trim().length > 0) {
    return NextResponse.json({ ok: true, silent: true }, { status: 200 });
  }

  // 2. Timing Trap (reject < 1.5s automated submissions)
  const timingError = verifyTimingTrap(body.form_opened_at);
  if (timingError) return timingError;

  // 3. Zod Validation + HTML/Control Character Sanitization
  const parsed = uploadInitSchema.safeParse({
    module_id: body.module_id,
    category: body.category ?? body.branch,
    title: body.title,
    uploader_name: body.uploader_name ?? body.author_name ?? "",
    device_id: body.device_id,
    file_size: body.file_size,
    file_name: body.file_name,
    sha256: body.sha256,
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Données invalides.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const {
    module_id,
    category,
    title,
    uploader_name,
    device_id,
    file_size,
    sha256,
  } = parsed.data;

  // 4. Cloudflare Turnstile Server Verification (enforced when configured, bypassed for staff)
  const isStaff = await isAuthenticatedStaffRequest(request);
  const { ip, subnet } = extractClientIpAndSubnet(request);
  const turnstileToken =
    typeof body.cf_turnstile_response === "string"
      ? body.cf_turnstile_response
      : null;
  const turnstileError = await checkStaffOrTurnstile(
    request,
    turnstileToken,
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

  // 5. Device Ban Gate + Rate Limiting (rate limit bypassed for authenticated staff)
  const gateError = await checkDeviceBanAndRateLimit(
    adminClient,
    device_id,
    subnet,
    { bypassRateLimit: isStaff }
  );
  if (gateError) return gateError;

  // 6. Authoritative Module + Semester Lookup
  const moduleLookup = await lookupModuleWithSemester(adminClient, module_id);
  if (moduleLookup.errorResponse) return moduleLookup.errorResponse;
  const { moduleRow, semesterCode } = moduleLookup;

  // 7. SHA-256 Deduplication Check
  const duplicateError = await checkDuplicateHash(adminClient, sha256);
  if (duplicateError) return duplicateError;

  // 8. Mint Short-Lived Signed Upload URL + HMAC Ticket
  const objectKey = buildStorageObjectKey(
    semesterCode,
    moduleRow.code,
    category,
    title
  );

  const { data: signedData, error: signedError } = await adminClient.storage
    .from(STORAGE_BUCKET)
    .createSignedUploadUrl(objectKey, { upsert: false });

  if (signedError || !signedData?.signedUrl || !signedData?.token) {
    return NextResponse.json(
      { error: "Impossible d'initialiser le transfert sécurisé vers le stockage." },
      { status: 500 }
    );
  }

  const upload_ticket = signUploadTicket({
    path: signedData.path,
    module_id,
    category,
    title,
    uploader_name,
    device_id,
    semester_code: semesterCode,
    module_name: moduleRow.name,
    file_size,
    sha256,
    exp: Date.now() + UPLOAD_TICKET_TTL_MS,
  });

  return NextResponse.json(
    {
      signedUrl: signedData.signedUrl,
      token: signedData.token,
      path: signedData.path,
      upload_ticket,
    },
    { status: 200 }
  );
}
