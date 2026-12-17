import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { hasAnyAdminPanelPermission, normalizePermissions } from "@/lib/permissions";
import type { UserRole } from "@/lib/types";

type CookieToSet = {
  name: string;
  value: string;
  options?: CookieOptions;
};

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return response;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const { pathname } = request.nextUrl;

  const isAdminDelegatesPage = pathname.startsWith("/admin/delegates");
  const isAdminDelegatesApi = pathname.startsWith("/api/admin/delegates");
  const isAdminBackupApi = pathname.startsWith("/api/admin/backup");
  const isAdminBugsApi = pathname.startsWith("/api/admin/bugs");
  const isAdminPage =
    pathname.startsWith("/admin") && !pathname.startsWith("/admin/login");
  const isAdminApi = pathname.startsWith("/api/admin");
  const isDelegatePage = pathname.startsWith("/delegate");
  const isChefPage = pathname === "/chef" || pathname.startsWith("/chef/");

  // Always refresh auth session cleanly via verified getUser()
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!isAdminPage && !isAdminApi && !isDelegatePage && !isChefPage) {
    return response;
  }

  if (!user) {
    if (isAdminApi) {
      return NextResponse.json(
        { error: "Authentification requise." },
        { status: 401 }
      );
    }
    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("role, permissions")
    .eq("id", user.id)
    .maybeSingle();

  const role = profileRow?.role as UserRole | undefined;
  const isValidRole =
    role === "developer" ||
    role === "admin" ||
    role === "chef" ||
    role === "delegate";

  if (!profileRow || !isValidRole) {
    if (isAdminApi) {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 }
      );
    }
    return NextResponse.redirect(
      new URL("/admin/login?error=forbidden", request.url)
    );
  }

  const permissions = normalizePermissions(profileRow.permissions);

  if (isAdminDelegatesApi && role !== "developer") {
    return NextResponse.json(
      { error: "Accès réservé au développeur." },
      { status: 403 }
    );
  }

  if (isAdminDelegatesPage && role !== "developer") {
    const fallback =
      role === "admin" ? "/admin" : role === "chef" ? "/chef" : "/delegate";
    return NextResponse.redirect(new URL(fallback, request.url));
  }

  if (isAdminApi && role === "chef") {
    return NextResponse.json(
      { error: "Accès réservé à l'administration." },
      { status: 403 }
    );
  }

  if ((isAdminBackupApi || isAdminBugsApi) && role !== "developer" && role !== "admin") {
    return NextResponse.json(
      { error: "Accès réservé à l'administration." },
      { status: 403 }
    );
  }

  if (isChefPage && role !== "chef" && role !== "developer") {
    const target =
      role === "admin"
        ? "/admin"
        : hasAnyAdminPanelPermission({ role, permissions })
          ? "/admin"
          : "/delegate";
    return NextResponse.redirect(new URL(target, request.url));
  }

  if ((isAdminPage || isDelegatePage) && role === "chef") {
    return NextResponse.redirect(new URL("/chef", request.url));
  }

  if (
    isAdminPage &&
    role === "delegate" &&
    !hasAnyAdminPanelPermission({ role, permissions })
  ) {
    return NextResponse.redirect(new URL("/delegate", request.url));
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
