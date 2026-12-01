import { submissionLimits } from "./lib/publicForms";
import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

/**
 * Check and record a rate limit hit.
 * Returns true if the request should be allowed, false if rate-limited.
 */
export const checkQrScan = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => (await submissionLimits.limit(ctx, "qrScan", { key })).ok,
});

/**
 * Clean up expired rate limit entries. Called by cron.
 */
export const cleanupExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db.query("rateLimits").collect();
    let cleaned = 0;

    for (const entry of expired) {
      if (entry.expiresAt < now) {
        await ctx.db.delete(entry._id);
        cleaned++;
      }
    }

    return { cleaned };
  },
});
