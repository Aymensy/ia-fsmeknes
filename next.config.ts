import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

function getSupabaseHosts(): { http: string; ws: string } {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      return {
        http: parsed.origin,
        ws: `wss://${parsed.host}`,
      };
    } catch {
      // Fallback to wildcard if env is malformed
    }
  }
  return {
    http: "https://*.supabase.co",
    ws: "wss://*.supabase.co",
  };
}

const supabaseHosts = getSupabaseHosts();

const cspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"} https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseHosts.http}`,
  `media-src 'self' blob: data: ${supabaseHosts.http}`,
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src 'self' ${supabaseHosts.http} ${supabaseHosts.ws} https://challenges.cloudflare.com`,
  // PDF previews: same-origin blob: documents (cached PDFs) and Supabase Storage
  `frame-src 'self' blob: ${supabaseHosts.http} https://challenges.cloudflare.com`,
  // Chromium's PDF viewer loads inside the blob: document, which inherits this
  // policy — it needs object-src permission for the PDF itself.
  `object-src 'self' blob: ${supabaseHosts.http}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  // Same-origin framing only (blob: PDF previews); external sites still blocked
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: cspDirectives.join("; "),
          },
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(self), geolocation=(), interest-cohort=()",
          },
          ...(isProd
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=63072000; includeSubDomains; preload",
                },
              ]
            : []),
        ],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
