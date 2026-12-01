import { internalMutation, query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

const addressValidator = v.optional(
  v.object({
    street: v.string(),
    city: v.string(),
    state: v.string(),
    zip: v.string(),
  }),
);

const sourceValidator = v.optional(
  v.union(
    v.literal("website"),
    v.literal("openHouse"),
    v.literal("referral"),
    v.literal("socialMedia"),
    v.literal("manual"),
    v.literal("other"),
  ),
);

/**
 * Create a new contact.
 */
export const create = mutation({
  args: {
    primaryName: v.string(),
    spouseName: v.optional(v.string()),
    primaryPhone: v.optional(v.string()),
    spousePhone: v.optional(v.string()),
    primaryEmail: v.optional(v.string()),
    spouseEmail: v.optional(v.string()),
    mailingAddress: addressValidator,
    secondaryAddress: addressValidator,
    source: sourceValidator,
    tags: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    return await ctx.db.insert("contacts", {
      organizationId: org._id,
      primaryName: args.primaryName,
      spouseName: args.spouseName,
      primaryPhone: args.primaryPhone,
      spousePhone: args.spousePhone,
      primaryEmail: args.primaryEmail?.trim().toLowerCase(),
      spouseEmail: args.spouseEmail,
      mailingAddress: args.mailingAddress,
      secondaryAddress: args.secondaryAddress,
      source: args.source,
      tags: args.tags,
      notes: args.notes,
      createdAt: Date.now(),
    });
  },
});

/**
 * Update an existing contact.
 */
export const update = mutation({
  args: {
    id: v.id("contacts"),
    primaryName: v.optional(v.string()),
    spouseName: v.optional(v.string()),
    primaryPhone: v.optional(v.string()),
    spousePhone: v.optional(v.string()),
    primaryEmail: v.optional(v.string()),
    spouseEmail: v.optional(v.string()),
    mailingAddress: addressValidator,
    secondaryAddress: addressValidator,
    source: sourceValidator,
    tags: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
    clearFields: v.optional(
      v.array(
        v.union(
          v.literal("spouseName"),
          v.literal("primaryPhone"),
          v.literal("spousePhone"),
          v.literal("primaryEmail"),
          v.literal("spouseEmail"),
          v.literal("mailingAddress"),
          v.literal("secondaryAddress"),
          v.literal("source"),
          v.literal("notes"),
        ),
      ),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const contact = await ctx.db.get(args.id);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }
    if (contact.deletedAt) {
      throw new Error("Cannot update a deleted contact");
    }

    const { id: _id, clearFields, ...updates } = args;
    if (updates.primaryEmail) updates.primaryEmail = updates.primaryEmail.trim().toLowerCase();
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }

    for (const field of clearFields ?? []) {
      if (updates[field] !== undefined)
        throw new Error("Cannot set and clear the same field");
      patch[field] = undefined;
    }
    await ctx.db.patch(args.id, patch);
    return null;
  },
});

/**
 * Soft delete a contact.
 */
export const remove = mutation({
  args: { id: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const contact = await ctx.db.get(args.id);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }

    await ctx.db.patch(args.id, { deletedAt: Date.now() });
  },
});

/**
 * Get a single contact by ID.
 */
export const get = query({
  args: { id: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const contact = await ctx.db.get(args.id);
    if (!contact || contact.organizationId !== org._id || contact.deletedAt) {
      return null;
    }
    return contact;
  },
});

/**
 * List contacts for the current org (excluding soft-deleted).
 */
export const list = query({
  args: {
    search: v.optional(v.string()),
    tag: v.optional(v.string()),
    source: sourceValidator,
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .collect();

    // Exclude soft-deleted
    contacts = contacts.filter((c) => !c.deletedAt);

    // Filter by tag
    if (args.tag) {
      const tag = args.tag;
      contacts = contacts.filter((c) => c.tags?.includes(tag));
    }

    // Filter by source
    if (args.source) {
      contacts = contacts.filter((c) => c.source === args.source);
    }

    // Search by name, email, phone
    if (args.search) {
      const term = args.search.toLowerCase();
      contacts = contacts.filter(
        (c) =>
          c.primaryName.toLowerCase().includes(term) ||
          (c.spouseName?.toLowerCase().includes(term) ?? false) ||
          (c.primaryEmail?.toLowerCase().includes(term) ?? false) ||
          (c.primaryPhone?.includes(term) ?? false),
      );
    }

    // Sort by name
    contacts.sort((a, b) => a.primaryName.localeCompare(b.primaryName));

    const maxResults = args.limit ?? 500;
    return contacts.slice(0, maxResults);
  },
});

/**
 * Toggle unsubscribe status for a contact.
 */
export const toggleUnsubscribe = mutation({
  args: { id: v.id("contacts") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const contact = await ctx.db.get(args.id);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }
    await ctx.db.patch(args.id, {
      unsubscribed: !contact.unsubscribed,
    });
    return { unsubscribed: !contact.unsubscribed };
  },
});

/**
 * Update tags on a contact (replaces all tags).
 */
export const updateTags = mutation({
  args: {
    id: v.id("contacts"),
    tags: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const contact = await ctx.db.get(args.id);
    if (!contact || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }
    await ctx.db.patch(args.id, { tags: args.tags });
  },
});

/**
 * Get insights after a contact import.
 * Returns: birthdays this week, contacts not reached in 90+ days, top scored contact.
 */
export const getImportInsights = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .collect();

    const activeContacts = contacts.filter((c) => !c.deletedAt);
    const now = Date.now();
    const ninetyDaysAgo = now - 90 * 24 * 60 * 60 * 1000;

    // Contacts not contacted in 90+ days
    const notContactedIn90Days = activeContacts.filter(
      (c) => !c.lastContactedAt || c.lastContactedAt < ninetyDaysAgo,
    ).length;

    // Top behavioral score
    const topScored = activeContacts
      .filter((c) => c.behavioralScore !== undefined && c.behavioralScore > 0)
      .sort((a, b) => (b.behavioralScore ?? 0) - (a.behavioralScore ?? 0))[0];

    return {
      birthdaysThisWeek: 0, // TODO: Add birthday field to contacts schema
      notContactedIn90Days,
      topScoredContact: topScored
        ? { name: topScored.primaryName, score: topScored.behavioralScore ?? 0 }
        : null,
    };
  },
});

/** Operator backfill. Pass the returned cursor until isDone is true. */
export const normalizeLegacyEmails = internalMutation({
  args: { cursor: v.union(v.null(), v.string()) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("contacts").paginate({ cursor, numItems: 100 });
    let updated = 0;
    for (const contact of page.page) {
      const email = contact.primaryEmail?.trim().toLowerCase();
      if (email !== contact.primaryEmail) {
        await ctx.db.patch(contact._id, { primaryEmail: email || undefined });
        updated++;
      }
    }
    return { cursor: page.continueCursor, isDone: page.isDone, updated };
  },
});
