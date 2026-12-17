import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth-server";
import { verifyOrigin } from "@/lib/security";
import { pushSendSchema } from "@/lib/validation";
import { broadcastAnnouncementPush } from "@/lib/web-push";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine non autorisée." },
      { status: 403 }
    );
  }

  const { errorResponse } = await requirePermission("can_post_announcements");
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const parsed = pushSendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  try {
    const stats = await broadcastAnnouncementPush(parsed.data);
    return NextResponse.json({ ok: true, ...stats });
  } catch {
    return NextResponse.json(
      { error: "Échec de l'envoi des notifications Web Push." },
      { status: 500 }
    );
  }
}
