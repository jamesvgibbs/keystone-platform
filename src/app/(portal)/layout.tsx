import { headers } from "next/headers";
import { fetchQuery } from "convex/nextjs";
import { api } from "../../../convex/_generated/api";
import { PortalTenantProvider } from "@/components/providers/portal-tenant-provider";
import { ConvexClientProvider } from "@/components/providers/convex-client-provider";
import Link from "next/link";
import { PLATFORM_NAME } from "@/lib/constants";
import { Brand } from "@/components/shared/brand";

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hostname = (await headers()).get("host")?.split(":")[0].toLowerCase() ?? "";
  const platform = process.env.NEXT_PUBLIC_PLATFORM_DOMAIN ?? "realplatform.com";
  const subdomain = hostname.endsWith(`.${platform}`) ? hostname.slice(0, -(platform.length + 1)) : null;
  const previewSubdomain = process.env.NODE_ENV !== "production" ? process.env.PORTAL_PREVIEW_SUBDOMAIN : undefined;
  let org = null;
  if (process.env.NEXT_PUBLIC_CONVEX_URL) {
    const tenant = subdomain || previewSubdomain;
    org = tenant ? await fetchQuery(api.subdomains.getBySubdomain, { subdomain: tenant })
      : await fetchQuery(api.subdomains.getByCustomDomain, { domain: hostname });
  }
  return (
    <ConvexClientProvider>
      <PortalTenantProvider organizationId={org?._id ?? null}>
    <div className="flex min-h-screen flex-col">
      <header className="border-b bg-background px-5 py-5">
        <nav className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5">
          <Brand href="/portal" label={org?.name ?? `${PLATFORM_NAME} Portal`} />
          <div className="flex flex-wrap gap-5 text-sm text-muted-foreground">
            <Link href="/portal/search" className="hover:underline">
              Search
            </Link>
            <Link href="/portal/account/favorites" className="hover:underline">
              Favorites
            </Link>
            <Link href="/portal/account" className="hover:underline">
              Account
            </Link>
            <Link href="/portal/register" className="hover:underline">
              Sign Up
            </Link>
          </div>
        </nav>
      </header>
      <main id="main-content" className="min-w-0 flex-1">{children}</main>
    </div>
      </PortalTenantProvider>
    </ConvexClientProvider>
  );
}
