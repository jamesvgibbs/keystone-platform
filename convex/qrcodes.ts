import { query, mutation, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

const qrTypeValidator = v.union(
  v.literal("contact"),
  v.literal("openHouse"),
  v.literal("newConstruction")
);

/**
 * List QR codes for the current org.
 */
export const list = query({
  args: {
    type: v.optional(qrTypeValidator),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let codes = await ctx.db
      .query("qrCodes")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .order("desc")
      .collect();

    if (args.type) {
      codes = codes.filter((c) => c.type === args.type);
    }

    return codes;
  },
});

/**
 * Get a single QR code by ID.
 */
export const get = query({
  args: { id: v.id("qrCodes") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const qr = await ctx.db.get(args.id);
    if (!qr || qr.organizationId !== org._id) return null;
    return qr;
  },
});

/**
 * Create a new QR code.
 */
export const create = mutation({
  args: {
    type: qrTypeValidator,
    destinationUrl: v.string(),
    associatedListingId: v.optional(v.id("listings")),
    associatedContactId: v.optional(v.id("contacts")),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    for (const id of [args.associatedListingId, args.associatedContactId]) {
      if (id && (await ctx.db.get(id))?.organizationId !== org._id) throw new Error("Associated record not found");
    }

    // Generate unique short code
    const code = generateShortCode();

    // Ensure uniqueness
    const existing = await ctx.db
      .query("qrCodes")
      .withIndex("by_code", (q) => q.eq("code", code))
      .unique();
    if (existing) {
      // Very rare collision — just append extra chars
      const code2 = code + generateShortCode().slice(0, 2);
      return await ctx.db.insert("qrCodes", {
        organizationId: org._id,
        code: code2,
        type: args.type,
        destinationUrl: args.destinationUrl,
        scanCount: 0,
        associatedListingId: args.associatedListingId,
        associatedContactId: args.associatedContactId,
        createdAt: Date.now(),
      });
    }

    return await ctx.db.insert("qrCodes", {
      organizationId: org._id,
      code,
      type: args.type,
      destinationUrl: args.destinationUrl,
      scanCount: 0,
      associatedListingId: args.associatedListingId,
      associatedContactId: args.associatedContactId,
      createdAt: Date.now(),
    });
  },
});

/**
 * Delete a QR code.
 */
export const remove = mutation({
  args: { id: v.id("qrCodes") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const qr = await ctx.db.get(args.id);
    if (!qr || qr.organizationId !== org._id) {
      throw new Error("QR code not found");
    }
    await ctx.db.delete(args.id);
  },
});

/**
 * Increment scan count on a QR code (internal, called by HTTP handler).
 */
export const incrementScanCount = internalMutation({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const qr = await ctx.db
      .query("qrCodes")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .unique();

    if (!qr) return null;

    await ctx.db.patch(qr._id, { scanCount: qr.scanCount + 1 });

    return qr;
  },
});

/**
 * Look up a QR code by its short code (internal).
 */
export const getByCode = internalMutation({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const qr = await ctx.db
      .query("qrCodes")
      .withIndex("by_code", (q) => q.eq("code", args.code))
      .unique();

    if (!qr) return null;

    // Increment scan count
    await ctx.db.patch(qr._id, { scanCount: qr.scanCount + 1 });

    const linked = qr.associatedContactId && await ctx.db.get(qr.associatedContactId);
    const contactId = linked && linked.organizationId === qr.organizationId ? linked._id : undefined;

    // Create alert for the agent
    await ctx.db.insert("alerts", {
      organizationId: qr.organizationId,
      contactId,
      type: "activity",
      message: `QR code scanned: ${qr.type} (${qr.code})`,
      isRead: false,
      createdAt: Date.now(),
    });

    // Log activity if there's an associated contact
    if (contactId) {
      await ctx.db.insert("contactActivity", {
        organizationId: qr.organizationId,
        contactId,
        activityType: "qr_scan",
        timestamp: Date.now(),
        metadata: { qrCode: qr.code, qrType: qr.type },
      });
    }

    return qr;
  },
});

function generateShortCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}
