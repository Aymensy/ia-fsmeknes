import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import {
  ANNOUNCEMENT_MEDIA_BUCKET,
  validateAnnouncementAudio,
  validateAnnouncementImage,
} from "@/lib/announcement-media";
import {
  ANNOUNCEMENT_SELECT,
  activeAnnouncementsFilter,
} from "@/lib/announcement-select";
import { getAuthProfile, requirePermission } from "@/lib/auth-server";
import { can, isChef, isDeveloper } from "@/lib/permissions";
import { verifyOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  announcementSchema,
  expiresAtSchema,
  sanitizeIdentityField,
} from "@/lib/validation";
import { broadcastAnnouncementPush } from "@/lib/web-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("announcements")
    .select(ANNOUNCEMENT_SELECT)
    .or(activeAnnouncementsFilter())
    .order("is_official", { ascending: false })
    .order("priority", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: "Impossible de charger les annonces." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { announcements: data ?? [] },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine non autorisée." },
      { status: 403 }
    );
  }

  const { auth: staff, errorResponse } = await requirePermission(
    "can_post_announcements"
  );
  if (errorResponse) return errorResponse;

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  let rawTitle: unknown;
  let rawContent: unknown;
  let rawPriority: unknown;
  let rawIsOfficial = false;
  let rawExpiresAt: unknown;
  let rawAudioDuration: unknown;
  let imageFile: File | null = null;
  let audioFile: File | null = null;

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Formulaire multipart invalide." },
        { status: 400 }
      );
    }

    rawTitle = formData.get("title");
    rawContent = formData.get("content");
    rawPriority = formData.get("priority") ?? "normal";
    rawIsOfficial = formData.get("is_official") === "true";
    const expiresEntry = formData.get("expires_at");
    rawExpiresAt = typeof expiresEntry === "string" ? expiresEntry : undefined;
    rawAudioDuration = formData.get("audio_duration_seconds");

    const imgEntry = formData.get("image");
    if (imgEntry instanceof File && imgEntry.size > 0) {
      imageFile = imgEntry;
    }
    const audEntry = formData.get("audio");
    if (audEntry instanceof File && audEntry.size > 0) {
      audioFile = audEntry;
    }
  } else {
    let body: {
      title?: unknown;
      content?: unknown;
      priority?: unknown;
      is_official?: unknown;
      expires_at?: unknown;
    };
    try {
      body = (await request.json()) as {
        title?: unknown;
        content?: unknown;
        priority?: unknown;
        is_official?: unknown;
        expires_at?: unknown;
      };
    } catch {
      return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
    }
    rawTitle = body.title;
    rawContent = body.content;
    rawPriority = body.priority;
    rawIsOfficial = body.is_official === true;
    rawExpiresAt = body.expires_at;
  }

  let isOfficial = false;
  if (isChef(staff.profile)) {
    isOfficial = true;
  } else if (isDeveloper(staff.profile)) {
    isOfficial = rawIsOfficial;
  } else if (rawIsOfficial) {
    return NextResponse.json(
      {
        error:
          "Seul le Chef de Département ou un développeur peut publier un avis officiel épinglé.",
      },
      { status: 403 }
    );
  }

  let audioDurationSeconds: number | null = null;
  if (audioFile && rawAudioDuration !== undefined && rawAudioDuration !== null && rawAudioDuration !== "") {
    const num = Number(rawAudioDuration);
    if (Number.isFinite(num) && num >= 0 && num <= 86400) {
      audioDurationSeconds = Math.round(num);
    }
  }

  const parsed = announcementSchema.safeParse({
    title: rawTitle,
    content: rawContent,
    priority: rawPriority,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const parsedExpiry = expiresAtSchema.safeParse(rawExpiresAt ?? undefined);
  if (!parsedExpiry.success) {
    return NextResponse.json(
      {
        error:
          parsedExpiry.error.issues[0]?.message ??
          "Date d'expiration invalide.",
      },
      { status: 400 }
    );
  }

  let validatedImage:
    | { buffer: Uint8Array; contentType: string; ext: string }
    | null = null;
  if (imageFile) {
    const res = await validateAnnouncementImage(imageFile);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    validatedImage = res;
  }

  let validatedAudio:
    | { buffer: Uint8Array; contentType: string; ext: string }
    | null = null;
  if (audioFile) {
    const res = await validateAnnouncementAudio(audioFile);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    validatedAudio = res;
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

  const uploadedPaths: string[] = [];
  let imageUrl: string | null = null;
  let imageStoragePath: string | null = null;
  let audioUrl: string | null = null;
  let audioStoragePath: string | null = null;

  const cleanupUploaded = async () => {
    if (uploadedPaths.length > 0) {
      await adminClient.storage
        .from(ANNOUNCEMENT_MEDIA_BUCKET)
        .remove(uploadedPaths)
        .catch(() => {});
    }
  };

  if (validatedImage) {
    const key = `images/${crypto.randomUUID()}.${validatedImage.ext}`;
    const { error: uploadErr } = await adminClient.storage
      .from(ANNOUNCEMENT_MEDIA_BUCKET)
      .upload(key, validatedImage.buffer, {
        contentType: validatedImage.contentType,
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json(
        { error: "Échec du téléversement de l'image." },
        { status: 500 }
      );
    }

    uploadedPaths.push(key);
    imageStoragePath = key;
    imageUrl = adminClient.storage
      .from(ANNOUNCEMENT_MEDIA_BUCKET)
      .getPublicUrl(key).data.publicUrl;
  }

  if (validatedAudio) {
    const key = `audio/${crypto.randomUUID()}.${validatedAudio.ext}`;
    const { error: uploadErr } = await adminClient.storage
      .from(ANNOUNCEMENT_MEDIA_BUCKET)
      .upload(key, validatedAudio.buffer, {
        contentType: validatedAudio.contentType,
        upsert: false,
      });

    if (uploadErr) {
      await cleanupUploaded();
      return NextResponse.json(
        { error: "Échec du téléversement de l'audio." },
        { status: 500 }
      );
    }

    uploadedPaths.push(key);
    audioStoragePath = key;
    audioUrl = adminClient.storage
      .from(ANNOUNCEMENT_MEDIA_BUCKET)
      .getPublicUrl(key).data.publicUrl;
  }

  const { data, error } = await adminClient
    .from("announcements")
    .insert({
      ...parsed.data,
      is_official: isOfficial,
      expires_at: parsedExpiry.data ?? null,
      author_id: staff.userId,
      author_name: sanitizeIdentityField(staff.profile.display_name),
      author_badge:
        sanitizeIdentityField(staff.profile.custom_title) ??
        (isChef(staff.profile) ? "Chef de Département" : null),
      image_url: imageUrl,
      image_storage_path: imageStoragePath,
      audio_url: audioUrl,
      audio_storage_path: audioStoragePath,
      audio_duration_seconds: validatedAudio ? audioDurationSeconds : null,
    })
    .select(ANNOUNCEMENT_SELECT)
    .single();

  if (error || !data) {
    await cleanupUploaded();
    return NextResponse.json(
      { error: "Échec de publication de l'annonce." },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/chef");
  revalidatePath("/admin");
  revalidatePath("/delegate");

  const mediaHints: string[] = [];
  if (imageUrl) mediaHints.push("[Photo]");
  if (audioUrl) mediaHints.push("[Audio]");
  const pushBody = [
    parsed.data.content.slice(0, 140),
    mediaHints.join(" "),
  ]
    .filter(Boolean)
    .join(" ");

  let pushStats = { configured: false, sent: 0, failed: 0, pruned: 0 };
  try {
    pushStats = await broadcastAnnouncementPush({
      title: parsed.data.title,
      body: pushBody,
      url: "/",
      tag: `announcement-${data.id}`,
      priority: parsed.data.priority,
      isOfficial,
    });
  } catch {
    // Web Push failure must never roll back a published announcement
  }

  return NextResponse.json(
    { announcement: data, push_stats: pushStats },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine non autorisée." },
      { status: 403 }
    );
  }

  const authRes = await getAuthProfile();
  if (authRes.status !== 200 || !authRes.auth) {
    return NextResponse.json(
      {
        error:
          authRes.status === 401
            ? "Authentification requise."
            : "Accès refusé.",
      },
      { status: authRes.status }
    );
  }
  const staff = authRes.auth;

  let body: {
    id?: string;
    title?: string;
    content?: string;
    priority?: string;
    is_official?: unknown;
    expires_at?: unknown;
  };
  try {
    body = (await request.json()) as {
      id?: string;
      title?: string;
      content?: string;
      priority?: string;
      is_official?: unknown;
      expires_at?: unknown;
    };
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: "ID manquant." }, { status: 400 });
  }

  const adminClient = getSupabaseAdmin();
  const { data: existingAnn, error: lookupErr } = await adminClient
    .from("announcements")
    .select("id, author_id, is_official")
    .eq("id", body.id)
    .maybeSingle();

  if (lookupErr) {
    return NextResponse.json(
      { error: "Erreur lors de la vérification de l'annonce." },
      { status: 500 }
    );
  }

  if (!existingAnn) {
    return NextResponse.json(
      { error: "Annonce introuvable." },
      { status: 404 }
    );
  }

  const canEdit = existingAnn.is_official
    ? isDeveloper(staff.profile) ||
      (isChef(staff.profile) && existingAnn.author_id === staff.userId)
    : can(staff.profile, "can_delete_any_announcement") ||
      (existingAnn.author_id === staff.userId &&
        can(staff.profile, "can_post_announcements"));

  if (!canEdit) {
    return NextResponse.json(
      { error: "Permission insuffisante pour modifier cette annonce." },
      { status: 403 }
    );
  }

  let nextIsOfficial = existingAnn.is_official as boolean;
  if (
    typeof body.is_official === "boolean" &&
    body.is_official !== existingAnn.is_official
  ) {
    if (!isDeveloper(staff.profile)) {
      return NextResponse.json(
        {
          error:
            "Seul le développeur peut modifier le statut officiel d'une annonce.",
        },
        { status: 403 }
      );
    }
    nextIsOfficial = body.is_official;
  }

  const parsed = announcementSchema.safeParse({
    title: body.title,
    content: body.content,
    priority: body.priority,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  let nextExpiresAt: string | null | undefined = undefined;
  if (Object.prototype.hasOwnProperty.call(body, "expires_at")) {
    const parsedExpiry = expiresAtSchema.safeParse(body.expires_at);
    if (!parsedExpiry.success) {
      return NextResponse.json(
        {
          error:
            parsedExpiry.error.issues[0]?.message ??
            "Date d'expiration invalide.",
        },
        { status: 400 }
      );
    }
    nextExpiresAt = parsedExpiry.data;
  }

  const updatePayload: {
    title: string;
    content: string;
    priority: "normal" | "urgent";
    is_official: boolean;
    expires_at?: string | null;
  } = {
    ...parsed.data,
    is_official: nextIsOfficial,
  };
  if (nextExpiresAt !== undefined) {
    updatePayload.expires_at = nextExpiresAt;
  }

  const { data, error } = await adminClient
    .from("announcements")
    .update(updatePayload)
    .eq("id", body.id)
    .select(ANNOUNCEMENT_SELECT)
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Échec de mise à jour de l'annonce." },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/chef");
  revalidatePath("/admin");
  revalidatePath("/delegate");

  return NextResponse.json({ announcement: data });
}

export async function DELETE(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json(
      { error: "Origine non autorisée." },
      { status: 403 }
    );
  }

  const authRes = await getAuthProfile();
  if (authRes.status !== 200 || !authRes.auth) {
    return NextResponse.json(
      {
        error:
          authRes.status === 401
            ? "Authentification requise."
            : "Accès refusé.",
      },
      { status: authRes.status }
    );
  }
  const staff = authRes.auth;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "ID manquant." }, { status: 400 });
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

  const { data: existing, error: fetchErr } = await adminClient
    .from("announcements")
    .select("id, author_id, is_official, image_storage_path, audio_storage_path")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json(
      { error: "Erreur lors de la recherche de l'annonce." },
      { status: 500 }
    );
  }

  if (!existing) {
    return NextResponse.json(
      { error: "Annonce introuvable." },
      { status: 404 }
    );
  }

  const canDelete = existing.is_official
    ? isDeveloper(staff.profile) ||
      (isChef(staff.profile) && existing.author_id === staff.userId)
    : can(staff.profile, "can_delete_any_announcement") ||
      (existing.author_id === staff.userId &&
        can(staff.profile, "can_delete_own_announcements"));

  if (!canDelete) {
    return NextResponse.json(
      { error: "Permission insuffisante pour supprimer cette annonce." },
      { status: 403 }
    );
  }

  const pathsToRemove = [
    existing?.image_storage_path,
    existing?.audio_storage_path,
  ].filter((p): p is string => typeof p === "string" && p.length > 0);

  if (pathsToRemove.length > 0) {
    await adminClient.storage
      .from(ANNOUNCEMENT_MEDIA_BUCKET)
      .remove(pathsToRemove)
      .catch(() => {});
  }

  const { error } = await adminClient
    .from("announcements")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json(
      { error: "Impossible de supprimer l'annonce." },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/chef");
  revalidatePath("/admin");
  revalidatePath("/delegate");

  return NextResponse.json({ ok: true });
}
