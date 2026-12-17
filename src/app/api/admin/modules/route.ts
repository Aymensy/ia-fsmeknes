import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth-server";
import { verifyOrigin } from "@/lib/security";
import { createClient } from "@/lib/supabase/server";
import { moduleSchema } from "@/lib/validation";

export async function GET() {
  const { errorResponse } = await requirePermission("can_manage_modules");
  if (errorResponse) return errorResponse;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("modules")
    .select("id, semester_id, name, code, display_order, created_at")
    .order("display_order", { ascending: true });

  if (error) {
    return NextResponse.json(
      { error: "Erreur de lecture des modules." },
      { status: 500 }
    );
  }

  return NextResponse.json({ modules: data ?? [] });
}

export async function POST(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const { errorResponse } = await requirePermission("can_manage_modules");
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const parsed = moduleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("modules")
    .insert(parsed.data)
    .select("id, semester_id, name, code, display_order, created_at")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Impossible de créer le module (code peut-être déjà utilisé)." },
      { status: 400 }
    );
  }

  revalidatePath("/");

  return NextResponse.json({ module: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const { errorResponse } = await requirePermission("can_manage_modules");
  if (errorResponse) return errorResponse;

  let body: {
    id?: string;
    semester_id?: string;
    name?: string;
    code?: string;
    display_order?: number;
  };
  try {
    body = (await request.json()) as {
      id?: string;
      semester_id?: string;
      name?: string;
      code?: string;
      display_order?: number;
    };
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: "ID manquant." }, { status: 400 });
  }

  const parsed = moduleSchema.safeParse({
    semester_id: body.semester_id,
    name: body.name,
    code: body.code,
    display_order: body.display_order,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("modules")
    .update(parsed.data)
    .eq("id", body.id)
    .select("id, semester_id, name, code, display_order, created_at")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Impossible de modifier le module." },
      { status: 400 }
    );
  }

  revalidatePath("/");

  return NextResponse.json({ module: data });
}

export async function DELETE(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const { errorResponse } = await requirePermission("can_manage_modules");
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "ID manquant." }, { status: 400 });
  }

  const supabase = await createClient();
  const { error } = await supabase.from("modules").delete().eq("id", id);

  if (error) {
    return NextResponse.json(
      { error: "Impossible de supprimer le module." },
      { status: 500 }
    );
  }

  revalidatePath("/");

  return NextResponse.json({ ok: true });
}
