import { query } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg } from "./auth";

/**
 * Aggregate dashboard statistics for the authenticated org.
 *
 * The client passes todayStart/todayEnd timestamps so that "today" is
 * calculated in the user's local timezone, not the server's UTC clock.
 *
 * Returns:
 * - todayShowingsCount: showings scheduled for today (pending/confirmed)
 * - activeTransactionCount: transactions with status "active"
 * - pendingTransactionValue: sum of price on pending transactions
 * - pendingTransactionCount: number of pending transactions
 * - newLeadsCount: contacts created in the last 7 days
 * - upcomingShowings: next 5 showings with contact/listing enrichment
 * - hotLeads: top 8 contacts by behavioral score (score > 0)
 * - recentActivity: last 10 org-wide contact activity events with contact names
 */
export const get = query({
  args: {
    todayStart: v.number(),
    todayEnd: v.number(),
  },
  handler: async (ctx, { todayStart, todayEnd }) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const now = Date.now();

    // ─── Today's Showings Count ───────────────────────────────────────────
    const allShowings = await ctx.db
      .query("showingRequests")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .collect();

    const todayShowings = allShowings.filter(
      (s) =>
        s.preferredDateTime >= todayStart &&
        s.preferredDateTime <= todayEnd &&
        (s.status === "pending" || s.status === "confirmed")
    );

    // ─── Upcoming Showings (next 5 future ones) ──────────────────────────
    const futureShowings = allShowings
      .filter(
        (s) =>
          s.preferredDateTime >= now &&
          (s.status === "pending" || s.status === "confirmed")
      )
      .sort((a, b) => a.preferredDateTime - b.preferredDateTime)
      .slice(0, 5);

    const upcomingShowings = await Promise.all(
      futureShowings.map(async (s) => {
        const [contact, listing] = await Promise.all([
          ctx.db.get(s.contactId),
          ctx.db.get(s.listingId),
        ]);
        return {
          _id: s._id,
          preferredDateTime: s.preferredDateTime,
          status: s.status,
          contactName: contact?.organizationId === org._id ? contact.primaryName : "Unknown",
          listingAddress: listing?.organizationId === org._id ? listing.address : "Unknown property",
        };
      })
    );

    // ─── Active Transactions Count ───────────────────────────────────────
    const activeTransactions = await ctx.db
      .query("transactions")
      .withIndex("by_organizationId_status", (q) =>
        q.eq("organizationId", org._id).eq("status", "active")
      )
      .collect();

    // ─── Pending Transactions Value ───────────────────────────────────────
    const pendingTransactions = await ctx.db
      .query("transactions")
      .withIndex("by_organizationId_status", (q) =>
        q.eq("organizationId", org._id).eq("status", "pending")
      )
      .collect();

    const pendingTransactionValue = pendingTransactions.reduce(
      (sum, t) => sum + (t.price ?? 0),
      0
    );

    // ─── New Leads (last 7 days) ──────────────────────────────────────────
    const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
    const allContacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .collect();

    const activeContacts = allContacts.filter((c) => !c.deletedAt);
    const newLeadsCount = activeContacts.filter(
      (c) => c.createdAt >= sevenDaysAgo
    ).length;

    // ─── Hot Leads (top 8 by behavioral score) ────────────────────────────
    const hotLeads = activeContacts
      .filter((c) => c.behavioralScore && c.behavioralScore > 0)
      .sort((a, b) => (b.behavioralScore ?? 0) - (a.behavioralScore ?? 0))
      .slice(0, 8)
      .map((c) => ({
        _id: c._id,
        name: c.primaryName,
        score: c.behavioralScore ?? 0,
        source: c.source,
        lastContactedAt: c.lastContactedAt,
      }));

    // ─── Recent Activity (last 10 events, enriched) ──────────────────────
    const rawActivity = await ctx.db
      .query("contactActivity")
      .withIndex("by_organizationId_timestamp", (q) =>
        q.eq("organizationId", org._id)
      )
      .order("desc")
      .take(10);

    const recentActivity = await Promise.all(
      rawActivity.map(async (a) => {
        const contact = await ctx.db.get(a.contactId);
        return {
          _id: a._id,
          activityType: a.activityType,
          timestamp: a.timestamp,
          contactName: contact?.organizationId === org._id ? contact.primaryName : "Unknown",
          contactId: a.contactId,
          metadata: a.metadata,
        };
      })
    );

    return {
      todayShowingsCount: todayShowings.length,
      activeTransactionCount: activeTransactions.length,
      pendingTransactionValue,
      pendingTransactionCount: pendingTransactions.length,
      newLeadsCount,
      upcomingShowings,
      hotLeads,
      recentActivity,
    };
  },
});
