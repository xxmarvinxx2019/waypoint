
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

type CookieToSet = {
  name: string;
  value: string;
  options: {
    [key: string]: unknown;
  };
};

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    return response;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),

      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        response = NextResponse.next({ request });

        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(
            name,
            value,
            options as Parameters<typeof response.cookies.set>[2]
          );
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;

  const adminLoginPath = path === "/admin/login";
  const adminPath = path.startsWith("/admin") && !adminLoginPath;

  const protectedPath =
    path.startsWith("/dashboard") ||
    path.startsWith("/onboarding") ||
    path.startsWith("/api/workspace") ||
    path.startsWith("/subscription-renewal") ||
    path.startsWith("/subscription-expired") ||
    adminPath;

  const authPath = path === "/login";

  // Redirect unauthenticated users from protected routes.
  if (protectedPath && !user) {
    const target = request.nextUrl.clone();

    target.pathname = adminPath ? "/admin/login" : "/login";
    target.searchParams.set("next", path);

    return NextResponse.redirect(target);
  }

  // API requests still enforce subscription status here. Dashboard page requests
  // are checked by the dashboard layout itself, so repeating the same database
  // lookups in middleware only adds latency to every navigation.
  if (user && path.startsWith("/api/workspace")) {
    const { data: membership } = await supabase
      .from("business_memberships")
      .select("business_id")
      .eq("user_id", user.id)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();

    if (membership?.business_id) {
      const { data: business } = await supabase
        .from("businesses")
        .select("is_demo,demo_expires_at")
        .eq("id", membership.business_id)
        .maybeSingle();

      if (business?.is_demo) {
        const demoExpired = !business.demo_expires_at || new Date(business.demo_expires_at).getTime() <= Date.now();
        if (demoExpired) {
          if (path.startsWith("/api/")) return NextResponse.json({ error: "This Waypoint demo has expired. Contact the team to extend access." }, { status: 403 });
          const target = request.nextUrl.clone();
          target.pathname = "/demo-expired";
          target.search = "";
          return NextResponse.redirect(target);
        }
      } else {
      const { data: subscription } = await supabase
        .from("subscriptions")
        .select("status,end_date")
        .eq("business_id", membership.business_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const expired =
        !!subscription &&
        (subscription.status !== "active" ||
          (!!subscription.end_date &&
            new Date(subscription.end_date).getTime() < Date.now()));

      if (expired) {
        if (path.startsWith("/api/")) {
          return NextResponse.json(
            {
              error:
                "Your Waypoint subscription has expired. Please renew to continue.",
            },
            { status: 402 }
          );
        }

        const target = request.nextUrl.clone();
        target.pathname = "/subscription-expired";
        target.search = "";

        return NextResponse.redirect(target);
      }
      }
    }
  }

  // Verify platform administrator access.
  if (adminPath && user) {
    const { data: isAdmin, error } = await supabase.rpc(
      "is_platform_admin"
    );

    if (error || !isAdmin) {
      const target = request.nextUrl.clone();

      target.pathname = "/admin/login";
      target.search = "";
      target.searchParams.set("reason", "unauthorized");

      return NextResponse.redirect(target);
    }
  }

  // Redirect authenticated administrators from the admin login page.
  if (adminLoginPath && user) {
    const { data: isAdmin } = await supabase.rpc("is_platform_admin");

    if (isAdmin) {
      const target = request.nextUrl.clone();

      target.pathname = "/admin";
      target.search = "";

      return NextResponse.redirect(target);
    }
  }

  // Redirect authenticated users away from the regular login page.
  if (authPath && user) {
    const { data: isAdmin } = await supabase.rpc("is_platform_admin");

    const target = request.nextUrl.clone();
    target.pathname = isAdmin ? "/admin" : "/dashboard";
    target.search = "";

    return NextResponse.redirect(target);
  }

  return response;
}
