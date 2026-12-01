"use client";

import { use } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { toast } from "sonner";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-4 border-b py-3">
      <span className="w-40 shrink-0 text-sm font-medium text-muted-foreground">
        {label}
      </span>
      <span className="text-sm">{value ?? "—"}</span>
    </div>
  );
}

function UsageBar({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number;
}) {
  const pct = limit > 0 ? Math.min((used / limit) * 100, 100) : 0;
  const color = pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-yellow-500" : "bg-green-500";
  return (
    <div>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span>
          {used.toLocaleString()} / {limit.toLocaleString()}
        </span>
      </div>
      <div className="mt-1 h-2 w-full rounded-md bg-muted">
        <div
          className={`h-2 rounded-md ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function OrgDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const org = useQuery(api.adminApi.orgDetail, { orgId: id as Id<"organizations"> });

  if (org === undefined) {
    return (
      <div>
        <h1 className="text-2xl font-semibold">Organization Detail</h1>
        <p className="mt-4 text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (org === null) {
    return (
      <div>
        <h1 className="text-2xl font-semibold">Organization Not Found</h1>
        <p className="mt-4 text-muted-foreground">
          The requested organization does not exist.
        </p>
        <Link href="/admin/organizations" className="mt-4 inline-block text-sm text-info hover:underline">
          Back to Organizations
        </Link>
      </div>
    );
  }

  const statusColors: Record<string, string> = {
    active: "bg-green-100 text-green-800",
    trialing: "bg-blue-100 text-blue-800",
    past_due: "bg-yellow-100 text-yellow-800",
    canceled: "bg-red-100 text-red-800",
  };

  const handleImpersonate = () => {
    // Placeholder: store org context in sessionStorage for impersonation
    if (typeof window !== "undefined") {
      sessionStorage.setItem("admin_impersonation_orgId", id);
      sessionStorage.setItem("admin_impersonation_orgName", org.name);
      toast.info(
        `Impersonation mode set for "${org.name}". Full implementation pending — this stores the org ID in session for the dashboard to read.`
      );
    }
  };

  const formatDate = (ts?: number) =>
    ts ? new Date(ts).toLocaleDateString() : "—";

  return (
    <div>
      <div className="flex items-center gap-4">
        <Link
          href="/admin/organizations"
          className="text-sm text-muted-foreground hover:underline"
        >
          Organizations
        </Link>
        <span className="text-muted-foreground">/</span>
        <h1 className="text-2xl font-semibold">{org.name}</h1>
        <span
          className={`rounded px-2 py-0.5 text-xs font-medium ${statusColors[org.status] ?? "bg-gray-100"}`}
        >
          {org.status}
        </span>
      </div>

      {/* Actions */}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={handleImpersonate}>
          Impersonate
        </Button>
      </div>

      {/* Organization Info */}
      <div className="mt-6">
        <h2 className="text-lg font-semibold">Details</h2>
        <div className="mt-2 max-w-xl">
          <DetailRow label="Name" value={org.name} />
          <DetailRow
            label="Tier"
            value={
              <span className="capitalize font-medium">{org.tier}</span>
            }
          />
          <DetailRow label="Status" value={org.status} />
          <DetailRow label="Subdomain" value={org.subdomain} />
          <DetailRow
            label="Custom Domain"
            value={
              org.customDomain ? (
                <span>
                  {org.customDomain}
                  {org.customDomainVerified ? (
                    <span className="ml-2 text-success text-xs">Verified</span>
                  ) : (
                    <span className="ml-2 text-yellow-600 text-xs">
                      Unverified
                    </span>
                  )}
                </span>
              ) : (
                "—"
              )
            }
          />
          <DetailRow label="Clerk Org ID" value={org.clerkOrgId} />
          <DetailRow label="Owner ID" value={org.ownerId} />
          <DetailRow
            label="Stripe Customer"
            value={org.stripeCustomerId ?? "—"}
          />
          <DetailRow
            label="Stripe Subscription"
            value={org.stripeSubscriptionId ?? "—"}
          />
          <DetailRow
            label="Trial Ends"
            value={formatDate(org.trialEndsAt)}
          />
          <DetailRow label="Created" value={formatDate(org.createdAt)} />
        </div>
      </div>

      {/* Stats */}
      <div className="mt-6">
        <h2 className="text-lg font-semibold">Stats</h2>
        <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:grid-cols-4 max-w-xl">
          <div className="rounded-lg border p-3 text-center">
            <p className="text-2xl font-semibold">{org.contactCount}</p>
            <p className="text-xs text-muted-foreground">Contacts</p>
          </div>
          <div className="rounded-lg border p-3 text-center">
            <p className="text-2xl font-semibold">{org.userCount}</p>
            <p className="text-xs text-muted-foreground">Users</p>
          </div>
          <div className="rounded-lg border p-3 text-center">
            <p className="text-2xl font-semibold">{org.listingCount}</p>
            <p className="text-xs text-muted-foreground">Listings</p>
          </div>
          <div className="rounded-lg border p-3 text-center">
            <p className="text-2xl font-semibold">{org.activeListingCount}</p>
            <p className="text-xs text-muted-foreground">Active Listings</p>
          </div>
        </div>
      </div>

      {/* Usage */}
      <div className="mt-6 max-w-xl">
        <h2 className="text-lg font-semibold">Current Period Usage</h2>
        {org.usage ? (
          <div className="mt-2 space-y-3">
            <UsageBar
              label="Emails"
              used={org.usage.emailsSent}
              limit={org.usage.emailsLimit}
            />
            <UsageBar
              label="SMS"
              used={org.usage.smsSent}
              limit={org.usage.smsLimit}
            />
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            No usage data for current billing period.
          </p>
        )}
      </div>

      {/* Team Members */}
      {org.users && org.users.length > 0 && (
        <div className="mt-6">
          <h2 className="text-lg font-semibold">Team Members</h2>
          <Table className="mt-2 w-full max-w-xl text-sm">
            <TableHeader>
              <TableRow className="border-b text-left">
                <TableHead className="px-3 py-2">Name</TableHead>
                <TableHead className="px-3 py-2">Email</TableHead>
                <TableHead className="px-3 py-2">Role</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {org.users.map((user: any) => (
                <TableRow key={user._id} className="border-b">
                  <TableCell className="px-3 py-2">{user.name}</TableCell>
                  <TableCell className="px-3 py-2 text-muted-foreground">
                    {user.email}
                  </TableCell>
                  <TableCell className="px-3 py-2 capitalize">{user.role}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* MLS Connections */}
      <div className="mt-6">
        <h2 className="text-lg font-semibold">MLS Connections</h2>
        {org.mlsConnections && org.mlsConnections.length > 0 ? (
          <ul className="mt-2 space-y-1">
            {org.mlsConnections.map((mls: string) => (
              <li key={mls} className="text-sm">
                {mls}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            No MLS connections configured.
          </p>
        )}
      </div>
    </div>
  );
}
