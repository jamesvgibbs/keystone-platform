import { acceptWebhook } from "./lib/webhookReceipt";
import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { logger } from "./lib/logger";

// Reserve one initial Checkout session per workspace. Stripe retries share its key.
export const reserveCheckout = internalMutation({
  args: { organizationId: v.id("organizations"), selection: v.string() },
  handler: async (ctx, args) => {
    const org = await ctx.db.get(args.organizationId);
    if (!org || (org.stripeSubscriptionId?.startsWith("sub_") && org.status !== "canceled")) throw new Error("Manage your existing subscription in billing settings");
    const active = org.checkoutReservation;
    if (active && active.expires > Date.now()) {
      if (active.selection !== args.selection) throw new Error("A checkout for another plan is open. Finish it or wait for it to expire.");
      return active.expires;
    }
    const expires = Math.floor(Date.now() / 1000 + 3600) * 1000;
    await ctx.db.patch(org._id, { checkoutReservation: { selection: args.selection, expires } });
    return expires;
  },
});

/**
 * Set the stripeSetupInProgress mutex flag.
 */
export const setStripeSetupInProgress = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    inProgress: v.boolean(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.organizationId, {
      stripeSetupInProgress: args.inProgress,
    });
  },
});

/**
 * Complete lazy Stripe init — store customer ID and clear mutex.
 */
export const handleLazyStripeInit = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    stripeCustomerId: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.organizationId, {
      stripeCustomerId: args.stripeCustomerId,
      stripeSetupInProgress: false,
    });
  },
});

/**
 * Bypass Stripe — activate an org without real Stripe integration.
 * Used during development/demo before legal and accounting are set up.
 * Sets placeholder IDs so the billing UI works correctly.
 */
export const bypassStripeActivation = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    tier: v.union(v.literal("solo"), v.literal("team"), v.literal("brokerage")),
  },
  handler: async (ctx, args) => {
    if (process.env.ENABLE_DEMO_TOOLS !== "true" || process.env.STRIPE_BYPASS_MODE !== "true") {
      throw new Error("Stripe bypass is disabled");
    }
    const org = await ctx.db.get(args.organizationId);
    if (!org) {
      logger.error(`Organization ${args.organizationId} not found for bypass`);
      return;
    }

    await ctx.db.patch(args.organizationId, {
      stripeCustomerId: `bypass_cus_${args.organizationId}`,
      stripeSubscriptionId: `bypass_sub_${args.organizationId}`,
      tier: args.tier,
      status: "active",
      stripeSetupInProgress: false,
    });

    logger.info(
      `Stripe bypassed for org ${args.organizationId}, set to ${args.tier}/active`
    );
  },
});

/**
 * Handle successful checkout — update org with Stripe IDs and active status.
 */
export const handleCheckoutCompleted = internalMutation({
  args: { eventId: v.optional(v.string()),
    organizationId: v.id("organizations"),
    stripeCustomerId: v.string(),
    stripeSubscriptionId: v.string(),
    paymentConfirmed: v.optional(v.boolean()),
    tier: v.string(),
  },
  handler: async (ctx, args) => {
    if (!await acceptWebhook(ctx, "stripe", args.eventId)) return;
    const org = await ctx.db.get(args.organizationId);
    if (!org) {
      logger.error(`Organization ${args.organizationId} not found`);
      return;
    }

    if (args.paymentConfirmed === false && org.stripeSubscriptionId === args.stripeSubscriptionId && org.status === "active") return;
    const validTiers = ["solo", "team", "brokerage"] as const;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tier = validTiers.includes(args.tier as any)
      ? (args.tier as (typeof validTiers)[number])
      : org.tier;

    await ctx.db.patch(args.organizationId, {
      stripeCustomerId: args.stripeCustomerId,
      stripeSubscriptionId: args.stripeSubscriptionId,
      tier,
      status: args.paymentConfirmed === false ? "past_due" : "active",
    });
  },
});

/**
 * Handle invoice paid — confirm active status.
 */
export const handleInvoicePaid = internalMutation({
  args: { eventId: v.optional(v.string()), stripeCustomerId: v.string() },
  handler: async (ctx, args) => {
    if (!await acceptWebhook(ctx, "stripe", args.eventId)) return;
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_stripeCustomerId", (q) => q.eq("stripeCustomerId", args.stripeCustomerId))
      .first();

    if (org && org.status !== "active") {
      await ctx.db.patch(org._id, { status: "active" });
    }
  },
});

/**
 * Handle payment failure — set past_due and create alert.
 */
export const handlePaymentFailed = internalMutation({
  args: { eventId: v.optional(v.string()), stripeCustomerId: v.string() },
  handler: async (ctx, args) => {
    if (!await acceptWebhook(ctx, "stripe", args.eventId)) return;
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_stripeCustomerId", (q) => q.eq("stripeCustomerId", args.stripeCustomerId))
      .first();

    if (!org) {
      logger.error(
        `Stripe payment_failed webhook for unknown customer ${args.stripeCustomerId} — orphaned subscription?`
      );
      return;
    }

    await ctx.db.patch(org._id, { status: "past_due" });

    await ctx.db.insert("alerts", {
      organizationId: org._id,
      type: "system",
      message:
        "Payment failed. Please update your payment method to avoid service interruption.",
      isRead: false,
      createdAt: Date.now(),
    });
  },
});

/**
 * Handle subscription update — sync tier changes.
 */
export const handleSubscriptionUpdated = internalMutation({
  args: { eventId: v.optional(v.string()),
    stripeSubscriptionId: v.string(),
    tier: v.optional(v.string()),
    cancelAtPeriodEnd: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    if (!await acceptWebhook(ctx, "stripe", args.eventId)) return;
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_stripeSubscriptionId", (q) => q.eq("stripeSubscriptionId", args.stripeSubscriptionId))
      .first();

    if (!org) {
      logger.error(
        `Stripe subscription_updated webhook for unknown subscription ${args.stripeSubscriptionId} — orphaned subscription?`
      );
      return;
    }

    const patch: Record<string, unknown> = {};

    if (args.tier) {
      const validTiers = ["solo", "team", "brokerage"];
      if (validTiers.includes(args.tier)) {
        patch.tier = args.tier;
      }
    }

    if (args.cancelAtPeriodEnd) {
      patch.subscriptionCanceledAt = Date.now();
    }

    if (Object.keys(patch).length > 0) {
      await ctx.db.patch(org._id, patch);
    }
  },
});

/**
 * Handle subscription deleted — set canceled.
 */
export const handleSubscriptionDeleted = internalMutation({
  args: { eventId: v.optional(v.string()), stripeSubscriptionId: v.string() },
  handler: async (ctx, args) => {
    if (!await acceptWebhook(ctx, "stripe", args.eventId)) return;
    const org = await ctx.db
      .query("organizations")
      .withIndex("by_stripeSubscriptionId", (q) => q.eq("stripeSubscriptionId", args.stripeSubscriptionId))
      .first();

    if (org) {
      await ctx.db.patch(org._id, { status: "canceled" });
    }
  },
});
