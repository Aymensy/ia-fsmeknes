import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth-server";
import { verifyOrigin } from "@/lib/security";
import { createClient } from "@/lib/supabase/server";
import { semesterSchema } from "@/lib/validation";

export async function GET() {
  const { errorResponse } = await requirePermission("can_manage_modules");
  if (errorResponse) return errorResponse;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("semesters")
    .select("id, code, label, is_active, display_order, created_at")
    .order("display_order", { ascending: true });

  if (error) {
    return NextResponse.json(
      { error: "Erreur de lecture des semestres." },
      { status: 500 }
    );
  }

  return NextResponse.json({ semesters: data ?? [] });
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

  const parsed = semesterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("semesters")
    .insert(parsed.data)
    .select("id, code, label, is_active, display_order, created_at")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Impossible de créer le semestre (code peut-être déjà existant)." },
      { status: 400 }
    );
  }

  revalidatePath("/");

  return NextResponse.json({ semester: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  if (!verifyOrigin(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const { errorResponse } = await requirePermission("can_manage_modules");
  if (errorResponse) return errorResponse;

  let body: {
    id?: string;
    code?: string;
    label?: string;
    is_active?: boolean;
    display_order?: number;
  };
  try {
    body = (await request.json()) as {
      id?: string;
      code?: string;
      label?: string;
      is_active?: boolean;
      display_order?: number;
    };
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: "ID manquant." }, { status: 400 });
  }

  const parsed = semesterSchema.safeParse({
    code: body.code,
    label: body.label,
    is_active: body.is_active,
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
    .from("semesters")
    .update(parsed.data)
    .eq("id", body.id)
    .select("id, code, label, is_active, display_order, created_at")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Impossible de modifier le semestre." },
      { status: 400 }
    );
  }

  revalidatePath("/");

  return NextResponse.json({ semester: data });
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
  const { error } = await supabase.from("semesters").delete().eq("id", id);

  if (error) {
    return NextResponse.json(
      { error: "Impossible de supprimer le semestre." },
      { status: 500 }
    );
  }

  revalidatePath("/");

  return NextResponse.json({ ok: true });
}
