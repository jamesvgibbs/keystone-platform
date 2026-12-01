"use node";

import { action } from "./_generated/server";
import { internal as _internal } from "./_generated/api";
import { checkoutSelection } from "./lib/billingCatalog";
import { getClerkClaims } from "./auth";
import { v } from "convex/values";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internal = _internal as any;

/**
 * Create a Stripe Checkout session for subscription.
 */
export const createCheckoutSession = action({
  args: {
    tier: v.optional(v.union(v.literal("solo"), v.literal("team"), v.literal("brokerage"))),
    priceId: v.optional(v.string()),
    isAnnual: v.optional(v.boolean()),
    seatCount: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId, minimum: "owner",
    });
    if (!org) throw new Error("Organization not found");
    if (org.ownerId !== identity.subject) throw new Error("Owner access required");

    const Stripe = (await import("stripe")).default;
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) throw new Error("STRIPE_SECRET_KEY not set");

    const stripe = new Stripe(secretKey);

    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ?? process.env.SITE_URL;

    if (!baseUrl) throw new Error("The billing return URL is not configured");
    if (org.stripeSubscriptionId?.startsWith("sub_") && org.status !== "canceled") {
      if (!org.stripeCustomerId?.startsWith("cus_")) throw new Error("Billing customer is missing");
      const portal = await stripe.billingPortal.sessions.create({
        customer: org.stripeCustomerId,
        return_url: `${baseUrl}/dashboard/settings/billing`,
      });
      return { url: portal.url };
    }
    const selection = checkoutSelection(args);

    const isEligibleForTrial = !org.stripeCustomerId && org.status === "trialing";

    const expires: number = await ctx.runMutation(internal.stripe.reserveCheckout, {
      organizationId: org._id, selection: JSON.stringify(selection.lineItems),
    });
    const session = await stripe.checkout.sessions.create({
      expires_at: expires / 1000,
      mode: "subscription",
      line_items: selection.lineItems,
      success_url: `${baseUrl}/dashboard/settings/billing?success=true`,
      cancel_url: `${baseUrl}/dashboard/settings/billing?canceled=true`,
      subscription_data: {
        ...(isEligibleForTrial ? { trial_period_days: 14 } : {}),
        metadata: {
          organizationId: org._id,
          clerkOrgId,
          tier: selection.tier,
        },
      },
      metadata: {
        organizationId: org._id,
        clerkOrgId,
        tier: selection.tier,
      },
      customer: org.stripeCustomerId?.startsWith("cus_") ? org.stripeCustomerId : undefined,
      customer_email: !org.stripeCustomerId?.startsWith("cus_") ? identity.email ?? undefined : undefined,
    }, { idempotencyKey: `checkout:${org._id}:${expires}` });

    return { url: session.url };
  },
});

/**
 * Bypass Stripe activation — used when STRIPE_BYPASS_MODE is true.
 * Simulates a successful checkout by setting placeholder Stripe IDs
 * and activating the org at the selected tier.
 */
export const bypassActivation = action({
  args: {
    tier: v.union(v.literal("solo"), v.literal("team"), v.literal("brokerage")),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId, minimum: "owner",
    });
    if (!org) throw new Error("Organization not found");
    if (org.ownerId !== identity.subject) throw new Error("Owner access required");

    await ctx.runMutation(internal.stripe.bypassStripeActivation, {
      organizationId: org._id,
      tier: args.tier,
    });

    return { status: "activated" as const };
  },
});

/**
 * Lazy Stripe initialization — creates a Stripe customer and trial subscription
 * on first dashboard load if the org doesn't have a stripeCustomerId yet.
 * Uses stripeSetupInProgress as a mutex to prevent race conditions (two tabs).
 */
export const ensureStripeCustomer = action({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) return { status: "no_org" as const };

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId, minimum: "owner",
    });
    if (!org) return { status: "org_not_ready" as const };

    // Already set up
    if (org.stripeCustomerId?.startsWith("cus_")) return { status: "already_setup" as const };

    // Mutex: another tab/request is already setting this up
    if (org.stripeSetupInProgress) return { status: "in_progress" as const };

    // Set mutex flag
    await ctx.runMutation(internal.stripe.setStripeSetupInProgress, {
      organizationId: org._id,
      inProgress: true,
    });

    try {
      // Check if Stripe is configured — if no secret key, use bypass mode
      const secretKey = process.env.STRIPE_SECRET_KEY;
      if (!secretKey) {
        await ctx.runMutation(internal.stripe.setStripeSetupInProgress, { organizationId: org._id, inProgress: false });
        return { status: "not_configured" as const };
      }

      const Stripe = (await import("stripe")).default;
      const stripe = new Stripe(secretKey);

      // Create Stripe customer
      const customer = await stripe.customers.create({
        email: identity.email ?? undefined,
        name: org.name,
        metadata: {
          organizationId: org._id,
          clerkOrgId,
        },
      }, { idempotencyKey: `organization-customer:${org._id}` });

      // Update org with Stripe customer ID (clear mutex)
      await ctx.runMutation(internal.stripe.handleLazyStripeInit, {
        organizationId: org._id,
        stripeCustomerId: customer.id,
      });

      return { status: "created" as const };
    } catch (error) {
      // Clear mutex on failure so retry is possible
      await ctx.runMutation(internal.stripe.setStripeSetupInProgress, {
        organizationId: org._id,
        inProgress: false,
      });
      throw error;
    }
  },
});

/**
 * Create a Stripe Customer Portal session for managing billing.
 */
export const createPortalSession = action({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId, minimum: "owner",
    });
    if (!org) throw new Error("Organization not found");
    if (org.ownerId !== identity.subject) throw new Error("Owner access required");

    if (!org.stripeCustomerId) {
      throw new Error("No billing account found. Subscribe first.");
    }

    const Stripe = (await import("stripe")).default;
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) throw new Error("STRIPE_SECRET_KEY not set");

    const stripe = new Stripe(secretKey);
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ?? process.env.SITE_URL;

    if (!baseUrl) throw new Error("The billing return URL is not configured");
    const session = await stripe.billingPortal.sessions.create({
      customer: org.stripeCustomerId,
      return_url: `${baseUrl}/dashboard/settings/billing`,
    });

    return { url: session.url };
  },
});
