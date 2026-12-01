import { internalMutation, query } from "./_generated/server";
import { type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { type Id } from "./_generated/dataModel";
import { getAuthenticatedOrg } from "./auth";

// ─── Scoring weights ─────────────────────────────────────────────────────────

const SCORE_WEIGHTS: Record<string, number> = {
  listing_view: 1,
  search: 1,
  favorite: 3,
  showing_request: 10,
  saved_search_created: 5,
  return_visit: 2,
  email_open: 1,
  email_click: 2,
  page_view: 0,
  open_house_visit: 5,
  qr_scan: 1,
};

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// ─── Default alert thresholds ────────────────────────────────────────────────

export const DEFAULT_THRESHOLDS = {
  listingViewsCount: 5,
  listingViewsDays: 7,
  savedSearchCreated: true,
  favoritesInSession: 3,
  returnVisitDaysInactive: 30,
  showingRequest: true,
  hotLeadScoreThreshold: 15,
};

// ─── Score calculation ───────────────────────────────────────────────────────

/**
 * Recalculate behavioral score for a contact based on 30-day rolling window.
 * Called after each new activity via mutation.
 */
export const recalculateScore = internalMutation({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, args) => {
    const contact = await ctx.db.get(args.contactId);
    if (!contact) return;

    const since = Date.now() - THIRTY_DAYS_MS;

    const activities = await ctx.db
      .query("contactActivity")
      .withIndex("by_contactId_timestamp", (q) =>
        q.eq("contactId", args.contactId).gte("timestamp", since)
      )
      .filter(q => q.eq(q.field("organizationId"), contact.organizationId))
      .collect();

    let score = 0;
    for (const activity of activities) {
      score += SCORE_WEIGHTS[activity.activityType] ?? 0;
    }

    await ctx.db.patch(args.contactId, { behavioralScore: score });

    return score;
  },
});

// ─── Threshold evaluation ────────────────────────────────────────────────────

/**
 * Evaluate behavioral thresholds for a contact and create alerts if met.
 * Called by the cron job every 15 minutes.
 */
export const evaluateThresholds = internalMutation({
  args: {
    contactId: v.id("contacts"),
    organizationId: v.id("organizations"),
  },
  handler: async (ctx, args) => {
    const contact = await ctx.db.get(args.contactId);
    if (contact?.organizationId !== args.organizationId) return;

    const now = Date.now();
    const thresholds = DEFAULT_THRESHOLDS;

    // Get recent activity
    const windowMs = thresholds.listingViewsDays * 24 * 60 * 60 * 1000;
    const recentActivities = await ctx.db
      .query("contactActivity")
      .withIndex("by_contactId_timestamp", (q) =>
        q.eq("contactId", args.contactId).gte("timestamp", now - windowMs)
      )
      .filter(q => q.eq(q.field("organizationId"), contact.organizationId))
      .collect();

    // Check listing views threshold
    const listingViews = recentActivities.filter((a) => a.activityType === "listing_view");
    if (listingViews.length >= thresholds.listingViewsCount) {
      await createAlertIfNew(
        ctx,
        args.organizationId,
        args.contactId,
        `Hot Lead: ${contact.primaryName} viewed ${listingViews.length} listings in ${thresholds.listingViewsDays} days`
      );
    }

    // Check favorites threshold (in any session)
    const favorites = recentActivities.filter((a) => a.activityType === "favorite");
    if (favorites.length >= thresholds.favoritesInSession) {
      await createAlertIfNew(
        ctx,
        args.organizationId,
        args.contactId,
        `${contact.primaryName} favorited ${favorites.length} listings recently`
      );
    }

    // Check hot lead score threshold
    if ((contact.behavioralScore ?? 0) >= thresholds.hotLeadScoreThreshold) {
      await createAlertIfNew(
        ctx,
        args.organizationId,
        args.contactId,
        `Hot Lead Alert: ${contact.primaryName} has a behavioral score of ${contact.behavioralScore}`
      );
    }
  },
});

/**
 * Helper: Create alert only if no unread alert with similar message exists.
 */
async function createAlertIfNew(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  contactId: Id<"contacts">,
  message: string
) {
  // Check for existing unread alert with similar message
  const existingAlerts = await ctx.db
    .query("alerts")
    .withIndex("by_organizationId_isRead", (q) => q.eq("organizationId", organizationId).eq("isRead", false))
    .collect();

  const hasSimilar = existingAlerts.some(
    (a) =>
      a.contactId === contactId &&
      a.type === "behavioral" &&
      a.message === message
  );

  if (!hasSimilar) {
    await ctx.db.insert("alerts", {
      organizationId,
      contactId,
      type: "behavioral" as const,
      message,
      isRead: false,
      createdAt: Date.now(),
    });
  }
}

// ─── Cron: process recent activity for threshold evaluation ──────────────────

/**
 * Process contacts with recent activity and evaluate thresholds.
 * Called every 15 minutes by cron.
 */
export const processRecentActivity = internalMutation({
  args: {},
  handler: async (ctx) => {
    const fifteenMinutesAgo = Date.now() - 15 * 60 * 1000;

    // Get all orgs
    const orgs = await ctx.db.query("organizations").collect();

    for (const org of orgs) {
      // Get recent activity for this org
      const recent = await ctx.db
        .query("contactActivity")
        .withIndex("by_organizationId_timestamp", (q) => q.eq("organizationId", org._id).gte("timestamp", fifteenMinutesAgo))
        .collect();

      // Get unique contact IDs
      const contactIds = [...new Set(recent.map((a) => a.contactId))];

      for (const contactId of contactIds) {
        // Recalculate score
        const contact = await ctx.db.get(contactId);
        if (contact?.organizationId !== org._id) continue;

        const since = Date.now() - THIRTY_DAYS_MS;
        const activities = await ctx.db
          .query("contactActivity")
          .withIndex("by_contactId_timestamp", (q) =>
            q.eq("contactId", contactId).gte("timestamp", since)
          )
      .filter(q => q.eq(q.field("organizationId"), contact.organizationId))
          .collect();

        let score = 0;
        for (const activity of activities) {
          score += SCORE_WEIGHTS[activity.activityType] ?? 0;
        }

        await ctx.db.patch(contactId, { behavioralScore: score });

        // Evaluate thresholds
        const thresholds = DEFAULT_THRESHOLDS;
        const windowMs = thresholds.listingViewsDays * 24 * 60 * 60 * 1000;
        const windowActivities = activities.filter(
          (a) => a.timestamp >= Date.now() - windowMs
        );

        const listingViews = windowActivities.filter((a) => a.activityType === "listing_view");
        if (listingViews.length >= thresholds.listingViewsCount) {
          await createAlertIfNew(
            ctx,
            org._id,
            contactId,
            `Hot Lead: ${contact.primaryName} viewed ${listingViews.length} listings in ${thresholds.listingViewsDays} days`
          );
        }

        const favorites = windowActivities.filter((a) => a.activityType === "favorite");
        if (favorites.length >= thresholds.favoritesInSession) {
          await createAlertIfNew(
            ctx,
            org._id,
            contactId,
            `${contact.primaryName} favorited ${favorites.length} listings recently`
          );
        }

        if (score >= thresholds.hotLeadScoreThreshold) {
          await createAlertIfNew(
            ctx,
            org._id,
            contactId,
            `Hot Lead Alert: ${contact.primaryName} has a behavioral score of ${score}`
          );
        }
      }
    }
  },
});

// ─── Dashboard queries ───────────────────────────────────────────────────────

/**
 * Get hot leads (top contacts by behavioral score).
 */
export const getHotLeads = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .collect();

    const hotLeads = contacts
      .filter((c) => !c.deletedAt && (c.behavioralScore ?? 0) > 0)
      .sort((a, b) => (b.behavioralScore ?? 0) - (a.behavioralScore ?? 0))
      .slice(0, args.limit ?? 10);

    // Enrich with recent activity summary
    const enriched = await Promise.all(
      hotLeads.map(async (contact) => {
        const recentActivity = await ctx.db
          .query("contactActivity")
          .withIndex("by_contactId", (q) => q.eq("contactId", contact._id))
          .order("desc")
          .take(5);

        return {
          ...contact,
          recentActivity: recentActivity.map((a) => ({
            type: a.activityType,
            timestamp: a.timestamp,
            metadata: a.metadata,
          })),
        };
      })
    );

    return enriched;
  },
});
