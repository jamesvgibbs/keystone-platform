import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import {
  developmentFeaturesEnabled,
  isFeatureRouteAvailable,
} from "@/lib/feature-readiness";

const PLATFORM_DOMAIN = process.env.NEXT_PUBLIC_PLATFORM_DOMAIN ?? "realplatform.com";

// Routes that require authentication
const isDashboardRoute = createRouteMatcher(["/dashboard(.*)"]);
const isAdminRoute = createRouteMatcher(["/admin(.*)"]);
// Public auth routes — never protect these
const isAuthRoute = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)"]);

/**
 * Determine the route type based on the hostname.
 *
 * Priority:
 * 1. Known custom domain → agent site / portal
 * 2. Subdomain (not www/app/admin/api) → agent site / portal
 * 3. app.realplatform.com → dashboard (Clerk auth)
 * 4. admin.realplatform.com → admin panel (Clerk auth, admin role)
 * 5. www.realplatform.com / realplatform.com → marketing site
 * 6. Otherwise → 404
 */
function getRouteType(
  hostname: string,
): "marketing" | "dashboard" | "admin" | "agent-site" | "unknown" {
  // Strip port for local development
  const host = hostname.replace(/:\d+$/, "");

  // Local development and Vercel preview — treat as marketing/dashboard based on path
  if (
    host === (process.env.NEXT_PUBLIC_APP_URL ? new URL(process.env.NEXT_PUBLIC_APP_URL).hostname : "") ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".vercel.app")
  ) {
    return "marketing"; // Path-based routing handles dashboard/admin/portal
  }

  // Platform subdomains
  if (host.endsWith(`.${PLATFORM_DOMAIN}`) || host === PLATFORM_DOMAIN) {
    const subdomain = host.replace(`.${PLATFORM_DOMAIN}`, "");

    // Reserved subdomains. Tenant subdomain claims must reject these:
    // see `convex/lib/subdomains.ts` (RESERVED_SUBDOMAINS) — keep in sync.
    if (host === PLATFORM_DOMAIN || subdomain === "www") return "marketing";
    if (subdomain === "app") return "dashboard";
    if (subdomain === "admin") return "admin";
    if (subdomain === "api") return "unknown"; // API routes handled separately

    // Any other subdomain is an agent site
    return "agent-site";
  }

  // Custom domain — look up org (placeholder for now, real lookup in Phase 1)
  // TODO: Query Convex for org by custom domain
  return "agent-site";
}

export default clerkMiddleware(async (auth, request: NextRequest) => {
  const hostname = request.headers.get("host") || "localhost";
  const routeType = getRouteType(hostname);

  // Never protect auth routes
  if (isAuthRoute(request)) {
    return NextResponse.next();
  }

  // Protect dashboard routes
  if (isDashboardRoute(request) || routeType === "dashboard") {
    await auth.protect();
  }

  // Protect admin routes
  if (isAdminRoute(request) || routeType === "admin") {
    await auth.protect();
    const { sessionClaims } = await auth();
    const claims = sessionClaims as Record<string, unknown> | null;
    const metadata = claims?.publicMetadata as
      | { platformAdmin?: boolean }
      | undefined;
    if (claims?.platformAdmin !== true && metadata?.platformAdmin !== true) {
      return new NextResponse("Platform administrator access required", {
        status: 403,
      });
    }
  }

  // Withheld features are unavailable by direct URL as well as navigation.
  if (
    !isFeatureRouteAvailable(request.nextUrl.pathname) ||
    (!developmentFeaturesEnabled && routeType === "agent-site" && !request.nextUrl.pathname.startsWith("/api/"))
  ) {
    return new NextResponse("Not found", { status: 404 });
  }

  // For agent sites, store the hostname for downstream resolution
  if (routeType === "agent-site") {
    const headers = new Headers(request.headers);
    headers.set("x-agent-hostname", hostname);
    const url = request.nextUrl.clone();
    if (
      !url.pathname.startsWith("/portal") &&
      !url.pathname.startsWith("/api") &&
      !url.pathname.startsWith("/qr/")
    ) {
      url.pathname = `/portal${url.pathname === "/" ? "" : url.pathname}`;
      return NextResponse.rewrite(url, { request: { headers } });
    }
    return NextResponse.next({ request: { headers } });
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
