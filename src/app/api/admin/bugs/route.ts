import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminOrDeveloper } from "@/lib/auth-server";
import { BUG_REPORT_SELECT } from "@/lib/bug-server";
import { verifyOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { bugReportUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

const statusFilterSchema = z.enum(["open", "resolved", "ignored", "all"]);
const sourceFilterSchema = z.enum(["auto", "manual", "all"]);
const uuidSchema = z.string().uuid("Identifiant de signalement invalide.");

export async function GET(request: Request) {
  const { errorResponse } = await requireAdminOrDeveloper();
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const rawStatus = searchParams.get("status") ?? "all";
  const rawSource = searchParams.get("source") ?? "all";
  const rawLimit = searchParams.get("limit");

  const parsedStatus = statusFilterSchema.safeParse(rawStatus);
  if (!parsedStatus.success) {
    return NextResponse.json(
      { error: "Filtre de statut invalide." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsedSource = sourceFilterSchema.safeParse(rawSource);
  if (!parsedSource.success) {
    return NextResponse.json(
      { error: "Filtre de source invalide." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : 100;
  const limit =
    Number.isFinite(parsedLimit) && parsedLimit >= 1
      ? Math.min(parsedLimit, 200)
      : 100;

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
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  let listQuery = adminClient
    .from("bug_reports")
    .select(BUG_REPORT_SELECT)
    .order("last_seen_at", { ascending: false })
    .limit(limit);

  if (parsedStatus.data !== "all") {
    listQuery = listQuery.eq("status", parsedStatus.data);
  }

  if (parsedSource.data !== "all") {
    listQuery = listQuery.eq("source", parsedSource.data);
  }

  const [listRes, openCountRes] = await Promise.all([
    listQuery,
    adminClient
      .from("bug_reports")
      .select("id", { count: "exact", head: true })
      .eq("status", "open"),
  ]);

  if (listRes.error) {
    return NextResponse.json(
      { error: "Impossible de charger les signalements." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      bugs: listRes.data ?? [],
      openCount: openCountRes.count ?? 0,
    },
    { headers: NO_STORE_HEADERS }
  );
}

export async function PATCH(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine de requête non autorisée." },
      { status: 403 }
    );
  }

  const { auth, errorResponse } = await requireAdminOrDeveloper();
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const parsed = bugReportUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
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

  const { id, status } = parsed.data;
  const resolvedByLabel = auth.profile.display_name
    ? `${auth.profile.display_name} (${auth.email})`
    : auth.email;

  const updateFields =
    status === "open"
      ? { resolved_at: null, resolved_by: null }
      : {
          resolved_at: new Date().toISOString(),
          resolved_by: resolvedByLabel.slice(0, 160),
        };

  const { data: updated, error } = await adminClient
    .from("bug_reports")
    .update({ status, ...updateFields })
    .eq("id", id)
    .select(BUG_REPORT_SELECT)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Impossible de mettre à jour le signalement." },
      { status: 500 }
    );
  }

  if (!updated) {
    return NextResponse.json(
      { error: "Signalement introuvable." },
      { status: 404 }
    );
  }

  return NextResponse.json({ bug: updated }, { headers: NO_STORE_HEADERS });
}

export async function DELETE(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine de requête non autorisée." },
      { status: 403 }
    );
  }

  const { errorResponse } = await requireAdminOrDeveloper();
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  let rawId: unknown = searchParams.get("id");

  if (!rawId) {
    try {
      const body = (await request.json()) as { id?: unknown };
      rawId = body?.id;
    } catch {
      rawId = null;
    }
  }

  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return NextResponse.json(
      { error: parsedId.error.issues[0]?.message ?? "Identifiant invalide." },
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

  const { data: deleted, error } = await adminClient
    .from("bug_reports")
    .delete()
    .eq("id", parsedId.data)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Impossible de supprimer le signalement." },
      { status: 500 }
    );
  }

  if (!deleted) {
    return NextResponse.json(
      { error: "Signalement introuvable." },
      { status: 404 }
    );
  }

  return NextResponse.json(
    { ok: true, deleted_id: parsedId.data },
    { headers: NO_STORE_HEADERS }
  );
}
