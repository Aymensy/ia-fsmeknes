import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};
import { extractClientIpAndSubnet, verifyOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type {
  AnnouncementReactionsMap,
  ReactionCounts,
  ReactionType,
  UserReactionsMap,
} from "@/lib/types";
import { deviceIdSchema, reactionToggleSchema } from "@/lib/validation";

const WINDOW_MS = 60_000;
const MAX_TOGGLES_PER_DEVICE_PER_MIN = 30;
const MAX_TOGGLES_PER_SUBNET_PER_MIN = 60;

const rateWindowMap = new Map<string, number[]>();

function isRateLimited(key: string, maxRequests: number): boolean {
  const now = Date.now();
  const timestamps = (rateWindowMap.get(key) ?? []).filter(
    (t) => now - t < WINDOW_MS
  );
  if (timestamps.length >= maxRequests) {
    rateWindowMap.set(key, timestamps);
    return true;
  }
  timestamps.push(now);
  rateWindowMap.set(key, timestamps);
  return false;
}

function emptyCounts(): ReactionCounts {
  return { seen: 0, helpful: 0, heart: 0 };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawDeviceId = searchParams.get("device_id");
  const parsedDevice = rawDeviceId
    ? deviceIdSchema.safeParse(rawDeviceId)
    : null;
  const deviceId = parsedDevice?.success ? parsedDevice.data : null;

  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("announcement_reactions")
    .select("announcement_id, reaction_type")
    .limit(10000);

  if (error) {
    return NextResponse.json(
      { error: "Impossible de charger les réactions." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  const counts: AnnouncementReactionsMap = {};
  for (const row of (rows ?? []) as Array<{
    announcement_id: string;
    reaction_type: ReactionType;
  }>) {
    const entry = (counts[row.announcement_id] ??= emptyCounts());
    if (row.reaction_type in entry) {
      entry[row.reaction_type]++;
    }
  }

  const userReactions: UserReactionsMap = {};
  if (deviceId) {
    const { data: mine } = await supabase
      .from("announcement_reactions")
      .select("announcement_id, reaction_type")
      .eq("device_id", deviceId);

    for (const row of (mine ?? []) as Array<{
      announcement_id: string;
      reaction_type: ReactionType;
    }>) {
      const list = (userReactions[row.announcement_id] ??= []);
      if (!list.includes(row.reaction_type)) {
        list.push(row.reaction_type);
      }
    }
  }

  return NextResponse.json(
    { counts, userReactions },
    { headers: NO_STORE_HEADERS }
  );
}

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
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const parsed = reactionToggleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const { announcement_id, device_id, reaction_type } = parsed.data;
  const { subnet } = extractClientIpAndSubnet(request);

  if (isRateLimited(`dev:${device_id}`, MAX_TOGGLES_PER_DEVICE_PER_MIN)) {
    return NextResponse.json(
      { error: "Trop d'actions rapides. Patientez un instant." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  const isLocalSubnet =
    subnet === "unknown" ||
    subnet.startsWith("127.") ||
    subnet.startsWith("::1");
  if (
    !isLocalSubnet &&
    isRateLimited(`sub:${subnet}`, MAX_TOGGLES_PER_SUBNET_PER_MIN)
  ) {
    return NextResponse.json(
      { error: "Trop d'actions depuis ce réseau. Patientez un instant." },
      { status: 429, headers: { "Retry-After": "60" } }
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

  const { data: bannedEntry } = await adminClient
    .from("banned_devices")
    .select("device_id")
    .eq("device_id", device_id)
    .maybeSingle();

  if (bannedEntry) {
    return NextResponse.json(
      { error: "Accès restreint suite au non-respect de la charte." },
      { status: 403 }
    );
  }

  const { data: annExists } = await adminClient
    .from("announcements")
    .select("id")
    .eq("id", announcement_id)
    .maybeSingle();

  if (!annExists) {
    return NextResponse.json(
      { error: "Annonce introuvable." },
      { status: 404 }
    );
  }

  const { data: existingRow } = await adminClient
    .from("announcement_reactions")
    .select("id")
    .eq("announcement_id", announcement_id)
    .eq("device_id", device_id)
    .eq("reaction_type", reaction_type)
    .maybeSingle();

  let active = false;
  if (existingRow) {
    const { error: delErr } = await adminClient
      .from("announcement_reactions")
      .delete()
      .eq("id", existingRow.id);

    if (delErr) {
      return NextResponse.json(
        { error: "Impossible de retirer la réaction." },
        { status: 500 }
      );
    }
    active = false;
  } else {
    const oneMinAgo = new Date(Date.now() - WINDOW_MS).toISOString();
    const { count: recentCount } = await adminClient
      .from("announcement_reactions")
      .select("id", { count: "exact", head: true })
      .eq("device_id", device_id)
      .gte("created_at", oneMinAgo);

    if ((recentCount ?? 0) >= MAX_TOGGLES_PER_DEVICE_PER_MIN) {
      return NextResponse.json(
        { error: "Limite de réactions atteinte. Réessayez dans une minute." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    const { error: insErr } = await adminClient
      .from("announcement_reactions")
      .insert({ announcement_id, device_id, reaction_type });

    if (insErr && insErr.code !== "23505") {
      return NextResponse.json(
        { error: "Impossible d'enregistrer la réaction." },
        { status: 500 }
      );
    }
    active = true;
  }

  const { data: updatedRows } = await adminClient
    .from("announcement_reactions")
    .select("reaction_type")
    .eq("announcement_id", announcement_id);

  const counts = emptyCounts();
  for (const r of (updatedRows ?? []) as Array<{ reaction_type: ReactionType }>) {
    if (r.reaction_type in counts) {
      counts[r.reaction_type]++;
    }
  }

  return NextResponse.json({
    ok: true,
    announcement_id,
    reaction_type,
    active,
    counts,
  });
}
