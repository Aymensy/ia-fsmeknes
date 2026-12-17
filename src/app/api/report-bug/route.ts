import { after, NextResponse } from "next/server";
import {
  BUG_REPORT_SELECT,
  computeAutoBugFingerprint,
  computeManualBugFingerprint,
  sendBugAlertWebhook,
} from "@/lib/bug-server";
import { extractClientIpAndSubnet, verifyOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { BugReport } from "@/lib/types";
import { bugReportCreateSchema, sanitizeText } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_CHARS = 16_384;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const DEDUP_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_AUTO_PER_HOUR = 15;
const MAX_MANUAL_PER_HOUR = 5;

const rateWindowMap = new Map<string, number[]>();

function isMemoryRateLimited(key: string, maxRequests: number): boolean {
  const now = Date.now();
  if (rateWindowMap.size > 1000) {
    for (const [entryKey, timestamps] of rateWindowMap.entries()) {
      const recent = timestamps.filter((t) => now - t < RATE_WINDOW_MS);
      if (recent.length === 0) {
        rateWindowMap.delete(entryKey);
      } else {
        rateWindowMap.set(entryKey, recent);
      }
    }
  }

  const timestamps = (rateWindowMap.get(key) ?? []).filter(
    (t) => now - t < RATE_WINDOW_MS
  );
  if (timestamps.length >= maxRequests) {
    rateWindowMap.set(key, timestamps);
    return true;
  }
  timestamps.push(now);
  rateWindowMap.set(key, timestamps);
  return false;
}

export async function POST(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine de requête non autorisée." },
      { status: 403 }
    );
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json(
      { error: "Corps de requête illisible." },
      { status: 400 }
    );
  }

  if (rawText.length > MAX_BODY_CHARS) {
    return NextResponse.json(
      { error: "Charge utile trop volumineuse." },
      { status: 413 }
    );
  }

  let rawBody: Record<string, unknown>;
  try {
    const parsedJson = JSON.parse(rawText) as unknown;
    if (
      !parsedJson ||
      typeof parsedJson !== "object" ||
      Array.isArray(parsedJson)
    ) {
      return NextResponse.json(
        { error: "Corps de requête JSON invalide." },
        { status: 400 }
      );
    }
    rawBody = parsedJson as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Corps de requête JSON invalide." },
      { status: 400 }
    );
  }

  // Silent honeypot trap for manual submissions
  if (rawBody.source === "manual") {
    const honeypotVal =
      rawBody.website_url ?? rawBody.website ?? rawBody.honeypot;
    if (typeof honeypotVal === "string" && honeypotVal.trim().length > 0) {
      return NextResponse.json({ ok: true, silent: true }, { status: 200 });
    }
  }

  const parsed = bugReportCreateSchema.safeParse({
    source: rawBody.source,
    category: rawBody.category,
    message: rawBody.message,
    stack_trace: rawBody.stack_trace,
    page_url: rawBody.page_url,
    viewport: rawBody.viewport,
    context: rawBody.context,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const { source, category, message, stack_trace, page_url, viewport, context } =
    parsed.data;

  const { ip, subnet } = extractClientIpAndSubnet(request);
  const maxPerHour =
    source === "auto" ? MAX_AUTO_PER_HOUR : MAX_MANUAL_PER_HOUR;
  const memoryRateKey = `${source}:${subnet !== "unknown" ? subnet : ip}`;

  if (isMemoryRateLimited(memoryRateKey, maxPerHour)) {
    return NextResponse.json(
      {
        error:
          "Trop de signalements envoyés depuis ce réseau. Réessayez plus tard.",
      },
      { status: 429, headers: { "Retry-After": "3600" } }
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

  const isLocalSubnet =
    subnet === "unknown" ||
    subnet.startsWith("127.") ||
    subnet.startsWith("::1");

  const oneHourAgo = new Date(Date.now() - RATE_WINDOW_MS).toISOString();

  if (!isLocalSubnet) {
    const { count: subnetCount, error: rateErr } = await adminClient
      .from("bug_reports")
      .select("id", { count: "exact", head: true })
      .eq("ip_subnet", subnet)
      .eq("source", source)
      .gte("created_at", oneHourAgo);

    if (!rateErr && (subnetCount ?? 0) >= maxPerHour) {
      return NextResponse.json(
        {
          error:
            "Limite de signalements atteinte pour ce réseau. Réessayez dans une heure.",
        },
        { status: 429, headers: { "Retry-After": "3600" } }
      );
    }
  }

  const rawUa = request.headers.get("user-agent") ?? "";
  const sanitizedUa = sanitizeText(rawUa, false).slice(0, 320) || null;

  const fingerprint =
    source === "auto"
      ? computeAutoBugFingerprint(category, message, page_url)
      : computeManualBugFingerprint();

  if (source === "auto") {
    const since24h = new Date(Date.now() - DEDUP_WINDOW_MS).toISOString();
    const { data: existing } = await adminClient
      .from("bug_reports")
      .select("id")
      .eq("fingerprint", fingerprint)
      .eq("status", "open")
      .gte("last_seen_at", since24h)
      .order("last_seen_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing?.id) {
      const { data: rpcRows, error: rpcErr } = await adminClient.rpc(
        "increment_bug_report_occurrence",
        { report_id: existing.id }
      );
      const updated = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
      if (!rpcErr && updated && typeof updated.occurrence_count === "number") {
        return NextResponse.json(
          {
            ok: true,
            id: updated.id as string,
            deduplicated: true,
            occurrence_count: updated.occurrence_count,
          },
          { status: 200 }
        );
      }
    }
  }

  const { data: inserted, error: insertError } = await adminClient
    .from("bug_reports")
    .insert({
      source,
      status: "open",
      category,
      message,
      stack_trace,
      page_url,
      user_agent: sanitizedUa,
      viewport,
      context,
      fingerprint,
      ip_subnet: isLocalSubnet ? null : subnet,
    })
    .select(BUG_REPORT_SELECT)
    .single();

  if (insertError || !inserted) {
    return NextResponse.json(
      { error: "Impossible d'enregistrer le signalement." },
      { status: 500 }
    );
  }

  if (process.env.BUG_ALERT_WEBHOOK_URL?.trim()) {
    const report = inserted as unknown as BugReport;
    after(async () => {
      await sendBugAlertWebhook(report);
    });
  }

  return NextResponse.json(
    {
      ok: true,
      id: (inserted as unknown as BugReport).id,
      deduplicated: false,
      occurrence_count: 1,
    },
    { status: 201 }
  );
}
