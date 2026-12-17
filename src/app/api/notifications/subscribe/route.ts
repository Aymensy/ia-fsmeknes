import { NextResponse } from "next/server";
import { verifyOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  deviceIdSchema,
  isAllowedPushEndpoint,
  pushSubscriptionSchema,
} from "@/lib/validation";

const MAX_GLOBAL_PUSH_SUBS_PER_HOUR = 200;

export async function POST(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine non autorisée." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const parsed = pushSubscriptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Abonnement push invalide." },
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

  const { endpoint, keys, device_id } = parsed.data;

  if (device_id) {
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
  }

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: recentSubs } = await adminClient
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true })
    .gte("created_at", oneHourAgo);

  if ((recentSubs ?? 0) >= MAX_GLOBAL_PUSH_SUBS_PER_HOUR) {
    return NextResponse.json(
      { error: "Trop d'abonnements récents. Réessayez plus tard." },
      { status: 429, headers: { "Retry-After": "3600" } }
    );
  }

  const { error } = await adminClient.from("push_subscriptions").upsert(
    {
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      device_id: device_id ?? null,
    },
    { onConflict: "endpoint" }
  );

  if (error) {
    return NextResponse.json(
      { error: "Impossible d'enregistrer l'abonnement notifications." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function DELETE(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine non autorisée." },
      { status: 403 }
    );
  }

  const urlParams = new URL(request.url).searchParams;
  let endpoint: string | null = urlParams.get("endpoint");
  let rawDeviceId: string | null = urlParams.get("device_id");

  if (!endpoint || !rawDeviceId) {
    try {
      const body = (await request.json()) as {
        endpoint?: unknown;
        device_id?: unknown;
      };
      if (!endpoint && typeof body.endpoint === "string") {
        endpoint = body.endpoint.trim();
      }
      if (!rawDeviceId && typeof body.device_id === "string") {
        rawDeviceId = body.device_id.trim();
      }
    } catch {
      // Ignore empty body
    }
  }

  if (!endpoint || !isAllowedPushEndpoint(endpoint)) {
    return NextResponse.json(
      { error: "Endpoint push manquant ou invalide." },
      { status: 400 }
    );
  }

  const parsedDevice = rawDeviceId ? deviceIdSchema.safeParse(rawDeviceId) : null;
  if (!parsedDevice || !parsedDevice.success) {
    return NextResponse.json(
      { error: "Identifiant d'appareil requis." },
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

  const { error } = await adminClient
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", endpoint)
    .eq("device_id", parsedDevice.data);

  if (error) {
    return NextResponse.json(
      { error: "Impossible de supprimer l'abonnement notifications." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
