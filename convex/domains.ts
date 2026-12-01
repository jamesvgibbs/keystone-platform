import type { Doc } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { verifiedWebsite, verifiedEmail } from "./lib/verifiedDomains";
import { query, mutation, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

async function scheduleProviderCleanup(ctx: MutationCtx, org: Doc<"organizations">) {
  if (org.customDomain && (org.managedHostnameId || org.managedEmailDomainId)) {
    await ctx.scheduler.runAfter(0, internal.domainActions.cleanupProviders, {
      domain: org.customDomain, hostnameId: org.managedHostnameId, emailDomainId: org.managedEmailDomainId,
    });
  }
}

/**
 * Get domain settings for the current org.
 */
export const getDomainSettings = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);
    return {
      subdomain: org.subdomain,
      customDomain: org.customDomain ?? null,
      customDomainVerified: verifiedWebsite(org),
      cloudflareHostnameId: org.cloudflareHostnameId ?? null,
      resendDomainId: org.resendDomainId ?? null,
      resendDomainVerified: verifiedEmail(org),
      emailDnsRecords: org.emailDnsRecords ?? [],
      cnameTarget: process.env.CLOUDFLARE_CNAME_TARGET ?? null,
    };
  },
});

/**
 * Set a custom domain on the org. Does NOT verify it yet.
 */
export const setCustomDomain = mutation({
  args: {
    domain: v.string(),
    cloudflareHostnameId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");

    const normalized = args.domain.toLowerCase().trim();

    // Basic domain validation
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/.test(normalized)) {
      throw new Error("Invalid domain format");
    }

    // Check no other org uses this domain
    const existing = await ctx.db
      .query("organizations")
      .withIndex("by_customDomain", (q) => q.eq("customDomain", normalized))
      .unique();

    if (existing && existing._id !== org._id) {
      throw new Error("Domain already in use by another organization");
    }

    if (org.customDomain === normalized) return;
    await scheduleProviderCleanup(ctx, org);
    await ctx.db.patch(org._id, {
      customDomain: normalized,
      customDomainVerified: false,
      domainVerificationSource: undefined,
      emailVerificationSource: undefined,
      managedHostnameId: undefined,
      managedEmailDomainId: undefined,
      cloudflareHostnameId: undefined,
      resendDomainId: undefined,
      resendDomainVerified: false,
      emailDnsRecords: undefined,
    });
  },
});

/**
 * Mark the custom domain as verified.
 */
export const verifyCustomDomain = mutation({
  args: {
    verified: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");

    if (!org.customDomain) {
      throw new Error("No custom domain configured");
    }

    if (args.verified) {
      throw new Error("Domain ownership must be verified by the provider; verification is not configured");
    }

    await ctx.db.patch(org._id, {
      customDomainVerified: args.verified,
    });
  },
});

/**
 * Remove the custom domain from the org.
 */
export const removeCustomDomain = mutation({
  args: {},
  handler: async (ctx) => {
    const { org } = await getWritableOrg(ctx, "admin");

    await scheduleProviderCleanup(ctx, org);
    await ctx.db.patch(org._id, {
      customDomain: undefined,
      customDomainVerified: undefined,
      domainVerificationSource: undefined,
      emailVerificationSource: undefined,
      managedHostnameId: undefined,
      managedEmailDomainId: undefined,
      cloudflareHostnameId: undefined,
      resendDomainId: undefined,
      resendDomainVerified: undefined,
      emailDnsRecords: undefined,
    });
  },
});

/**
 * Set the Resend email domain ID and verification status.
 */
export const setEmailDomain = mutation({
  args: {
    resendDomainId: v.string(),
    verified: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");

    void org; void args;
    throw new Error("Email domains must be configured through the provider action");
  },
});

/**
 * Update the Resend email domain verification status.
 */
export const updateEmailDomainStatus = mutation({
  args: {
    verified: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx, "admin");

    if (args.verified) {
      throw new Error("Domain ownership must be verified by the provider; verification is not configured");
    }

    await ctx.db.patch(org._id, {
      resendDomainVerified: args.verified,
    });
  },
});

export const applyProviderStatus = internalMutation({
  args: {
    organizationId: v.id("organizations"), expectedDomain: v.string(),
    cloudflareHostnameId: v.optional(v.string()), customDomainVerified: v.optional(v.boolean()),
    resendDomainId: v.optional(v.string()), resendDomainVerified: v.optional(v.boolean()),
    emailDnsRecords: v.optional(v.array(v.object({ type: v.string(), name: v.string(), value: v.string() }))),
  },
  handler: async (ctx, args) => {
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.customDomain !== args.expectedDomain) throw new Error("The configured domain changed; retry verification");
    const { organizationId, expectedDomain: _domain, ...fields } = args;
    const updates = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
    await ctx.db.patch(organizationId, {
      ...updates,
      ...(args.cloudflareHostnameId ? { managedHostnameId: args.cloudflareHostnameId } : {}),
      ...(args.resendDomainId ? { managedEmailDomainId: args.resendDomainId } : {}),
      ...(args.customDomainVerified !== undefined ? { domainVerificationSource: "cloudflare" as const } : {}),
      ...(args.resendDomainVerified !== undefined ? { emailVerificationSource: "resend" as const } : {}),
    });
  },
});
