import { normalizePermissions } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import type { UserProfile, UserRole } from "@/lib/types";

const PDF_MAGIC_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

/**
 * Verifies Origin / Referer header against the request host or configured Vercel / site origin
 * to block CSRF and unauthorized third-party API abuse.
 */
export function verifyOrigin(request: Request): boolean {
  const originHeader = request.headers.get("origin");
  const refererHeader = request.headers.get("referer");
  const hostHeader =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");

  const allowedOrigins = new Set<string>();

  if (hostHeader) {
    const proto = request.headers.get("x-forwarded-proto") ?? "https";
    allowedOrigins.add(`${proto}://${hostHeader}`.toLowerCase());
    allowedOrigins.add(`https://${hostHeader}`.toLowerCase());
    allowedOrigins.add(`http://${hostHeader}`.toLowerCase());
  }

  if (process.env.NEXT_PUBLIC_SITE_URL) {
    try {
      allowedOrigins.add(new URL(process.env.NEXT_PUBLIC_SITE_URL).origin.toLowerCase());
    } catch {
      // Ignore malformed env
    }
  }

  if (process.env.VERCEL_URL) {
    allowedOrigins.add(`https://${process.env.VERCEL_URL}`.toLowerCase());
  }

  if (process.env.NODE_ENV !== "production") {
    allowedOrigins.add("http://localhost:3000");
    allowedOrigins.add("http://127.0.0.1:3000");
  }

  if (originHeader) {
    return allowedOrigins.has(originHeader.toLowerCase());
  }

  if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin.toLowerCase();
      return allowedOrigins.has(refOrigin);
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Extracts client IP and derives a /24 (IPv4) or /48 (IPv6) subnet for secondary rate limiting.
 */
export function extractClientIpAndSubnet(request: Request): {
  ip: string;
  subnet: string;
} {
  // Prefer platform-verified headers over client-supplied X-Forwarded-For prefixes
  const vercelIp = request.headers.get("x-vercel-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const forwardedFor = request.headers.get("x-forwarded-for");
  const rawIp =
    vercelIp?.split(",")[0]?.trim() ||
    realIp?.trim() ||
    forwardedFor?.split(",")[0]?.trim() ||
    "unknown";

  const cleanIp = rawIp.replace(/^::ffff:/i, "");

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(cleanIp)) {
    const parts = cleanIp.split(".");
    return {
      ip: cleanIp,
      subnet: `${parts[0]}.${parts[1]}.${parts[2]}.0/24`,
    };
  }

  if (cleanIp.includes(":")) {
    const segments = cleanIp.split(":").slice(0, 3).join(":");
    return {
      ip: cleanIp,
      subnet: `${segments}::/48`,
    };
  }

  return { ip: cleanIp, subnet: "unknown" };
}

/**
 * Checks whether the byte slice starts with the `%PDF-` magic header.
 */
export function hasPdfHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < PDF_MAGIC_BYTES.length) {
    return false;
  }

  for (let i = 0; i < PDF_MAGIC_BYTES.length; i++) {
    if (bytes[i] !== PDF_MAGIC_BYTES[i]) {
      return false;
    }
  }

  return true;
}

/**
 * Checks whether the byte slice contains the `%%EOF` PDF trailer marker.
 */
export function hasPdfEofTrailer(bytes: Uint8Array): boolean {
  const tailText = new TextDecoder("latin1").decode(bytes);
  return tailText.includes("%%EOF");
}

/**
 * Strictly inspects raw bytes for `%PDF-` header magic bytes and `%%EOF` trailer.
 * Never relies on client MIME type or filename extension.
 */
export function verifyPdfMagicBytes(buffer: Uint8Array): boolean {
  if (buffer.byteLength < 64 || !hasPdfHeader(buffer)) {
    return false;
  }

  const tailStart = Math.max(0, buffer.byteLength - 2048);
  return hasPdfEofTrailer(buffer.subarray(tailStart));
}

/**
 * Verifies Cloudflare Turnstile token server-side when TURNSTILE_SECRET_KEY is configured.
 * Gracefully falls back in local/unconfigured environments without crashing uploads.
 */
export async function verifyTurnstileToken(
  token: string | null,
  remoteIp: string
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();

  if (!secret) {
    return { ok: true, skipped: true };
  }

  const trimmedToken = token?.trim() ?? "";
  if (trimmedToken.length === 0 || trimmedToken.length > 2048) {
    return {
      ok: false,
      error: "Vérification anti-bot requise. Veuillez réessayer.",
    };
  }

  try {
    const body = new URLSearchParams();
    body.set("secret", secret);
    body.set("response", trimmedToken);
    if (remoteIp && remoteIp !== "unknown") {
      body.set("remoteip", remoteIp);
    }

    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: AbortSignal.timeout(10_000),
        body: body.toString(),
        cache: "no-store",
      }
    );

    if (!res.ok) {
      return {
        ok: false,
        error: "Échec de communication avec Cloudflare Turnstile.",
      };
    }

    const data = (await res.json()) as { success?: boolean; action?: string };
    if (!data.success || (data.action && data.action !== "upload_resource")) {
      return {
        ok: false,
        error: "Vérification anti-bot échouée. Veuillez recharger le widget.",
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Impossible de valider le jeton de sécurité.",
    };
  }
}

/**
 * Server-side auth & role verification helper using verified Supabase Auth getUser().
 */
export async function requireRole(
  allowedRoles: UserRole[]
): Promise<{ userId: string; email: string; profile: UserProfile } | null> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, email, role, display_name, custom_title, permissions, created_at")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    return null;
  }

  if (!allowedRoles.includes(profile.role as UserRole)) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email ?? profile.email,
    profile: {
      ...(profile as Omit<
        UserProfile,
        "permissions" | "display_name" | "custom_title"
      >),
      display_name: (profile.display_name as string | null) ?? null,
      custom_title: (profile.custom_title as string | null) ?? null,
      permissions: normalizePermissions(profile.permissions),
    },
  };
}
