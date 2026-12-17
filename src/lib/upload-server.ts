import crypto from "crypto";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAuthProfile } from "@/lib/auth-server";
import {
  hasPdfEofTrailer,
  hasPdfHeader,
  verifyTurnstileToken,
} from "@/lib/security";
import type { ResourceCategory } from "@/lib/types";
import { sanitizeText } from "@/lib/validation";

export const MAX_PDF_BYTES = 15 * 1024 * 1024;
export const MIN_PDF_BYTES = 64;
export const MAX_UPLOADS_PER_HOUR = 5;
export const MIN_FORM_FILL_MS = 1500;
export const STORAGE_BUCKET = "academic-files";
export const UPLOAD_TICKET_TTL_MS = 15 * 60 * 1000;

export interface UploadTicketPayload {
  path: string;
  module_id: string;
  category: ResourceCategory;
  title: string;
  uploader_name: string;
  device_id: string;
  semester_code: string;
  module_name: string;
  file_size: number;
  sha256: string;
  exp: number;
}

function getUploadTicketSecret(): Buffer {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey) {
    throw new Error(
      "Configuration serveur incomplète : SUPABASE_SERVICE_ROLE_KEY manquant."
    );
  }
  return crypto
    .createHash("sha256")
    .update(`ia-fsmeknes:upload-ticket:v1:${serviceRoleKey}`)
    .digest();
}

/**
 * Signs an upload authorization ticket with HMAC-SHA256 so /api/upload/complete
 * trusts only validated metadata and server-minted storage paths.
 */
export function signUploadTicket(payload: UploadTicketPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getUploadTicketSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

/**
 * Verifies an HMAC-SHA256 upload authorization ticket and validates all payload fields and expiry.
 */
export function verifyUploadTicket(ticket: string): UploadTicketPayload | null {
  try {
    const parts = ticket.split(".");
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    if (!encoded || !sig) return null;

    const expectedSig = crypto
      .createHmac("sha256", getUploadTicketSecret())
      .update(encoded)
      .digest("base64url");

    const actualBuf = Buffer.from(sig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (
      actualBuf.byteLength !== expectedBuf.byteLength ||
      !crypto.timingSafeEqual(actualBuf, expectedBuf)
    ) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<UploadTicketPayload>;

    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.path !== "string" ||
      parsed.path.length < 5 ||
      parsed.path.startsWith("/") ||
      parsed.path.includes("..") ||
      parsed.path.includes("\\") ||
      !parsed.path.endsWith(".pdf") ||
      typeof parsed.module_id !== "string" ||
      parsed.module_id.length === 0 ||
      (parsed.category !== "Cours" &&
        parsed.category !== "TD" &&
        parsed.category !== "Exercices" &&
        parsed.category !== "Examens") ||
      typeof parsed.title !== "string" ||
      parsed.title.length < 3 ||
      typeof parsed.uploader_name !== "string" ||
      parsed.uploader_name.length === 0 ||
      typeof parsed.device_id !== "string" ||
      parsed.device_id.length === 0 ||
      typeof parsed.semester_code !== "string" ||
      parsed.semester_code.length === 0 ||
      typeof parsed.module_name !== "string" ||
      parsed.module_name.length === 0 ||
      typeof parsed.file_size !== "number" ||
      !Number.isInteger(parsed.file_size) ||
      parsed.file_size < MIN_PDF_BYTES ||
      parsed.file_size > MAX_PDF_BYTES ||
      typeof parsed.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(parsed.sha256) ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      Date.now() > parsed.exp
    ) {
      return null;
    }

    return parsed as UploadTicketPayload;
  } catch {
    return null;
  }
}

/**
 * Rejects automated submissions completed faster than MIN_FORM_FILL_MS.
 */
export function verifyTimingTrap(openedAtRaw: unknown): NextResponse | null {
  const openedAtMs =
    typeof openedAtRaw === "number"
      ? openedAtRaw
      : typeof openedAtRaw === "string" && openedAtRaw.trim() !== ""
        ? Number(openedAtRaw)
        : Number.NaN;

  if (
    !Number.isFinite(openedAtMs) ||
    openedAtMs <= 0 ||
    Date.now() - openedAtMs < MIN_FORM_FILL_MS
  ) {
    return NextResponse.json(
      { error: "Soumission trop rapide. Veuillez réessayer." },
      { status: 400 }
    );
  }

  return null;
}

/**
 * Checks whether the incoming request carries an active authenticated staff session
 * (`developer`, `admin`, `chef`, or `delegate`).
 */
export async function isAuthenticatedStaffRequest(
  request: Request
): Promise<boolean> {
  const cookieHeader = request.headers.get("cookie") ?? "";
  if (!cookieHeader.includes("sb-")) {
    return false;
  }

  try {
    const staffAuth = await getAuthProfile();
    return staffAuth.status === 200 && Boolean(staffAuth.auth);
  } catch {
    return false;
  }
}

/**
 * Enforces Cloudflare Turnstile when TURNSTILE_SECRET_KEY is configured, bypassing for authenticated staff.
 */
export async function checkStaffOrTurnstile(
  request: Request,
  turnstileToken: string | null,
  ip: string,
  isStaffOverride?: boolean
): Promise<NextResponse | null> {
  const hasTurnstileSecret = Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
  if (!hasTurnstileSecret) {
    return null;
  }

  const isStaffRequest =
    typeof isStaffOverride === "boolean"
      ? isStaffOverride
      : await isAuthenticatedStaffRequest(request);

  if (isStaffRequest) {
    return null;
  }

  const turnstileResult = await verifyTurnstileToken(turnstileToken, ip);
  if (!turnstileResult.ok) {
    return NextResponse.json(
      { error: turnstileResult.error ?? "Vérification anti-bot refusée." },
      { status: 403 }
    );
  }

  return null;
}

/**
 * Enforces banned_devices gate and strict 5-uploads/hour rate limit per device_id and IP subnet
 * (rate limit bypassed when `options.bypassRateLimit` is true for authenticated staff).
 */
export async function checkDeviceBanAndRateLimit(
  adminClient: SupabaseClient,
  deviceId: string,
  subnet: string,
  options?: { bypassRateLimit?: boolean }
): Promise<NextResponse | null> {
  const { data: bannedEntry, error: banCheckError } = await adminClient
    .from("banned_devices")
    .select("device_id")
    .eq("device_id", deviceId)
    .maybeSingle();

  if (banCheckError) {
    return NextResponse.json(
      { error: "Erreur lors de la vérification de sécurité." },
      { status: 500 }
    );
  }

  if (bannedEntry) {
    return NextResponse.json(
      { error: "Accès restreint suite au non-respect de la charte." },
      { status: 403 }
    );
  }

  if (options?.bypassRateLimit) {
    return null;
  }

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  const { count: deviceCount, error: deviceRateErr } = await adminClient
    .from("activity_logs")
    .select("id", { count: "exact", head: true })
    .eq("device_id", deviceId)
    .gte("created_at", oneHourAgo);

  if (deviceRateErr) {
    return NextResponse.json(
      { error: "Erreur lors du contrôle de fréquence." },
      { status: 500 }
    );
  }

  if ((deviceCount ?? 0) >= MAX_UPLOADS_PER_HOUR) {
    return NextResponse.json(
      {
        error:
          "Limite atteinte : maximum 5 envois par heure autorisés par appareil.",
      },
      { status: 429, headers: { "Retry-After": "3600" } }
    );
  }

  const isLocalSubnet =
    subnet === "unknown" ||
    subnet.startsWith("127.") ||
    subnet.startsWith("::1");

  if (!isLocalSubnet) {
    const { count: subnetCount, error: subnetRateErr } = await adminClient
      .from("activity_logs")
      .select("id", { count: "exact", head: true })
      .eq("ip_subnet", subnet)
      .gte("created_at", oneHourAgo);

    if (!subnetRateErr && (subnetCount ?? 0) >= MAX_UPLOADS_PER_HOUR) {
      return NextResponse.json(
        {
          error:
            "Trop d'envois détectés depuis ce réseau. Réessayez dans une heure.",
        },
        { status: 429, headers: { "Retry-After": "3600" } }
      );
    }
  }

  return null;
}

export async function lookupModuleWithSemester(
  adminClient: SupabaseClient,
  moduleId: string
): Promise<
  | {
      moduleRow: { id: string; name: string; code: string };
      semesterCode: string;
      errorResponse: null;
    }
  | {
      moduleRow: null;
      semesterCode: null;
      errorResponse: NextResponse;
    }
> {
  const { data: moduleRow, error: moduleErr } = await adminClient
    .from("modules")
    .select("id, name, code, semesters!inner(code)")
    .eq("id", moduleId)
    .maybeSingle();

  if (moduleErr || !moduleRow) {
    return {
      moduleRow: null,
      semesterCode: null,
      errorResponse: NextResponse.json(
        { error: "Module introuvable." },
        { status: 404 }
      ),
    };
  }

  const semesterRelation = moduleRow.semesters as
    | { code: string }
    | { code: string }[];
  const semesterCode = Array.isArray(semesterRelation)
    ? semesterRelation[0]?.code
    : semesterRelation?.code;

  if (!semesterCode) {
    return {
      moduleRow: null,
      semesterCode: null,
      errorResponse: NextResponse.json(
        { error: "Semestre associé introuvable." },
        { status: 404 }
      ),
    };
  }

  return {
    moduleRow: {
      id: moduleRow.id,
      name: moduleRow.name,
      code: moduleRow.code,
    },
    semesterCode,
    errorResponse: null,
  };
}

export async function checkDuplicateHash(
  adminClient: SupabaseClient,
  fileHash: string
): Promise<NextResponse | null> {
  const { data: existingDuplicate, error: dupCheckError } = await adminClient
    .from("resources")
    .select("id")
    .eq("file_hash", fileHash)
    .maybeSingle();

  if (dupCheckError) {
    return NextResponse.json(
      { error: "Erreur lors de la vérification des doublons." },
      { status: 500 }
    );
  }

  if (existingDuplicate) {
    return NextResponse.json(
      {
        error: "Ce document a déjà été partagé sur la plateforme.",
        duplicate_resource_id: existingDuplicate.id,
      },
      { status: 409 }
    );
  }

  return null;
}

export function buildStorageObjectKey(
  semesterCode: string,
  moduleCode: string,
  category: ResourceCategory,
  title: string
): string {
  const safeSlug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 48);

  return `${semesterCode}/${moduleCode}/${category}/${crypto.randomUUID()}-${
    safeSlug || "document"
  }.pdf`;
}

/**
 * Deletes a Storage object ONLY if no committed row in `resources` references it,
 * preventing replay requests from removing already-published documents.
 */
export async function safeRemoveUnreferencedObject(
  adminClient: SupabaseClient,
  storagePath: string
): Promise<void> {
  try {
    const { data, error } = await adminClient
      .from("resources")
      .select("id")
      .eq("storage_path", storagePath)
      .maybeSingle();
    if (error || data) {
      return;
    }
    await adminClient.storage.from(STORAGE_BUCKET).remove([storagePath]);
  } catch {
    // Ignore best-effort cleanup errors
  }
}

function parsePositiveInteger(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return null;
}

/**
 * Verifies that the directly uploaded object exists in Supabase Storage, matches expected
 * PDF size/MIME limits, and carries valid `%PDF-` header and `%%EOF` trailer bytes.
 */
export async function verifyUploadedPdfObject(
  adminClient: SupabaseClient,
  storagePath: string,
  expectedSize: number
): Promise<
  | { ok: true; actualSize: number }
  | { ok: false; status: number; error: string }
> {
  const { data: infoData, error: infoError } = await adminClient.storage
    .from(STORAGE_BUCKET)
    .info(storagePath);

  if (infoError || !infoData) {
    return {
      ok: false,
      status: 400,
      error:
        "Le fichier PDF est introuvable dans le stockage. Veuillez réessayer.",
    };
  }

  const actualSize =
    parsePositiveInteger(infoData.size) ??
    parsePositiveInteger(infoData.metadata?.size) ??
    parsePositiveInteger(infoData.metadata?.contentLength);

  if (
    actualSize === null ||
    actualSize < MIN_PDF_BYTES ||
    actualSize > MAX_PDF_BYTES ||
    actualSize !== expectedSize
  ) {
    await safeRemoveUnreferencedObject(adminClient, storagePath);
    return {
      ok: false,
      status: 400,
      error:
        actualSize !== null && actualSize > MAX_PDF_BYTES
          ? "La taille du PDF doit être comprise entre 1 octet et 15 Mo."
          : "Le fichier transféré ne correspond pas à la taille déclarée.",
    };
  }

  const rawMime =
    infoData.contentType ?? infoData.metadata?.mimetype ?? "";
  const actualMime =
    typeof rawMime === "string"
      ? rawMime.toLowerCase().split(";")[0].trim()
      : "";

  if (actualMime && actualMime !== "application/pdf") {
    await safeRemoveUnreferencedObject(adminClient, storagePath);
    return {
      ok: false,
      status: 400,
      error: "Type de fichier refusé : seul le format PDF est autorisé.",
    };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    return {
      ok: false,
      status: 503,
      error: "Configuration serveur Supabase incomplète.",
    };
  }

  const encodedPath = storagePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const objectUrl = `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/${STORAGE_BUCKET}/${encodedPath}`;
  const tailStart = Math.max(0, actualSize - 2048);

  const authHeaders = {
    Authorization: `Bearer ${serviceRoleKey}`,
    apikey: serviceRoleKey,
  };

  let headRes: Response;
  let tailRes: Response;
  try {
    [headRes, tailRes] = await Promise.all([
      fetch(objectUrl, {
        headers: { ...authHeaders, Range: "bytes=0-15" },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }),
      fetch(objectUrl, {
        headers: { ...authHeaders, Range: `bytes=${tailStart}-${actualSize - 1}` },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }),
    ]);
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Impossible de vérifier l'intégrité du fichier PDF dans le stockage.",
    };
  }

  if (!headRes.ok || !tailRes.ok) {
    return {
      ok: false,
      status: 400,
      error: "Impossible de vérifier l'intégrité du fichier PDF dans le stockage.",
    };
  }

  if (!actualMime) {
    const headerMime = (headRes.headers.get("content-type") ?? "")
      .toLowerCase()
      .split(";")[0]
      .trim();
    if (headerMime && headerMime !== "application/pdf") {
      await safeRemoveUnreferencedObject(adminClient, storagePath);
      return {
        ok: false,
        status: 400,
        error: "Type de fichier refusé : seul le format PDF est autorisé.",
      };
    }
  }

  const [headBuf, tailBuf] = await Promise.all([
    headRes.arrayBuffer(),
    tailRes.arrayBuffer(),
  ]);

  if (
    !hasPdfHeader(new Uint8Array(headBuf)) ||
    !hasPdfEofTrailer(new Uint8Array(tailBuf))
  ) {
    await safeRemoveUnreferencedObject(adminClient, storagePath);
    return {
      ok: false,
      status: 400,
      error:
        "Fichier rejeté : signature binaire PDF (%PDF-) invalide ou corrompue.",
    };
  }

  return { ok: true, actualSize };
}

export async function recordUploadActivityLog(
  adminClient: SupabaseClient,
  request: Request,
  entry: {
    resourceId: string;
    title: string;
    semesterCode: string;
    moduleName: string;
    category: ResourceCategory;
    deviceId: string;
    ip: string;
    subnet: string;
  }
): Promise<void> {
  const rawUa = request.headers.get("user-agent") ?? "";
  const sanitizedUa = sanitizeText(rawUa).slice(0, 280);

  await adminClient.from("activity_logs").insert({
    resource_id: entry.resourceId,
    file_name: entry.title,
    semester_code: entry.semesterCode,
    module_name: entry.moduleName,
    category: entry.category,
    device_id: entry.deviceId,
    user_agent: sanitizedUa || null,
    ip_address: entry.ip,
    ip_subnet: entry.subnet,
  });
}
