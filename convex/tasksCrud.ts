import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthenticatedOrg, getWritableOrg } from "./auth";

import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

async function validateLinks(ctx: MutationCtx, organizationId: Id<"organizations">, args: {
  linkedContactId?: Id<"contacts">;
  linkedTransactionId?: Id<"transactions">;
  assignedTo?: Id<"users">;
}) {
  for (const id of [args.linkedContactId, args.linkedTransactionId, args.assignedTo]) {
    if (!id) continue;
    const linked = await ctx.db.get(id);
    if (!linked || linked.organizationId !== organizationId) throw new Error("Linked record not found");
  }
}

/**
 * Create a standalone task.
 */
export const create = mutation({
  args: {
    title: v.string(),
    description: v.optional(v.string()),
    dueDate: v.optional(v.number()),
    linkedContactId: v.optional(v.id("contacts")),
    linkedTransactionId: v.optional(v.id("transactions")),
    assignedTo: v.optional(v.id("users")),
    priority: v.optional(
      v.union(v.literal("low"), v.literal("medium"), v.literal("high")),
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    await validateLinks(ctx, org._id, args);

    return await ctx.db.insert("tasks", {
      organizationId: org._id,
      title: args.title,
      description: args.description,
      dueDate: args.dueDate,
      linkedContactId: args.linkedContactId,
      linkedTransactionId: args.linkedTransactionId,
      assignedTo: args.assignedTo,
      priority: args.priority ?? "medium",
      status: "pending",
      createdAt: Date.now(),
    });
  },
});

/**
 * Update a task.
 */
export const update = mutation({
  args: {
    id: v.id("tasks"),
    clearFields: v.optional(
      v.array(
        v.union(
          v.literal("dueDate"),
          v.literal("description"),
          v.literal("linkedContactId"),
          v.literal("linkedTransactionId"),
        ),
      ),
    ),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    dueDate: v.optional(v.number()),
    linkedContactId: v.optional(v.id("contacts")),
    linkedTransactionId: v.optional(v.id("transactions")),
    assignedTo: v.optional(v.id("users")),
    priority: v.optional(
      v.union(v.literal("low"), v.literal("medium"), v.literal("high")),
    ),
    status: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("in_progress"),
        v.literal("completed"),
      ),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const task = await ctx.db.get(args.id);
    if (!task || task.organizationId !== org._id) {
      throw new Error("Task not found");
    }

    await validateLinks(ctx, org._id, args);
    const { id: _id, clearFields, ...updates } = args;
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
 * Delete a task.
 */
export const remove = mutation({
  args: { id: v.id("tasks") },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);
    const task = await ctx.db.get(args.id);
    if (!task || task.organizationId !== org._id) {
      throw new Error("Task not found");
    }
    await ctx.db.delete(args.id);
  },
});

/**
 * Get a single task.
 */
export const get = query({
  args: { id: v.id("tasks") },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);
    const task = await ctx.db.get(args.id);
    if (!task || task.organizationId !== org._id) {
      return null;
    }
    return task;
  },
});

/**
 * List tasks with filters.
 */
export const list = query({
  args: {
    status: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("in_progress"),
        v.literal("completed"),
      ),
    ),
    priority: v.optional(
      v.union(v.literal("low"), v.literal("medium"), v.literal("high")),
    ),
    linkedTransactionId: v.optional(v.id("transactions")),
    linkedContactId: v.optional(v.id("contacts")),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { org } = await getAuthenticatedOrg(ctx);

    let tasks = await ctx.db
      .query("tasks")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .collect();

    if (args.status) {
      tasks = tasks.filter((t) => t.status === args.status);
    }

    if (args.priority) {
      tasks = tasks.filter((t) => t.priority === args.priority);
    }

    if (args.linkedTransactionId) {
      tasks = tasks.filter(
        (t) => t.linkedTransactionId === args.linkedTransactionId,
      );
    }

    if (args.linkedContactId) {
      tasks = tasks.filter((t) => t.linkedContactId === args.linkedContactId);
    }

    if (args.search) {
      const term = args.search.toLowerCase();
      tasks = tasks.filter(
        (t) =>
          t.title.toLowerCase().includes(term) ||
          (t.description?.toLowerCase().includes(term) ?? false),
      );
    }

    // Enrich with contact/transaction names
    const enriched = await Promise.all(
      tasks.map(async (t) => {
        let contactName: string | undefined;
        let transactionAddress: string | undefined;
        if (t.linkedContactId) {
          const contact = await ctx.db.get(t.linkedContactId);
          contactName = contact?.organizationId === org._id ? contact.primaryName : undefined;
        }
        if (t.linkedTransactionId) {
          const txn = await ctx.db.get(t.linkedTransactionId);
          transactionAddress = txn?.organizationId === org._id ? txn.propertyAddress : undefined;
        }
        return { ...t, contactName, transactionAddress };
      }),
    );

    // Sort: overdue first, then by due date, then by priority
    const priorityWeight = { high: 0, medium: 1, low: 2 };
    enriched.sort((a, b) => {
      // Completed items last
      if (a.status === "completed" && b.status !== "completed") return 1;
      if (b.status === "completed" && a.status !== "completed") return -1;

      // Then by due date
      if (a.dueDate && b.dueDate) return a.dueDate - b.dueDate;
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;

      // Then by priority
      return (
        (priorityWeight[a.priority ?? "medium"] ?? 1) -
        (priorityWeight[b.priority ?? "medium"] ?? 1)
      );
    });

    return enriched;
  },
});

/**
 * List upcoming tasks (next 7 days + overdue) for dashboard widget.
 */
export const listUpcoming = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await getAuthenticatedOrg(ctx);

    const tasks = await ctx.db
      .query("tasks")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", org._id))
      .collect();

    const now = Date.now();
    const sevenDaysFromNow = now + 7 * 24 * 60 * 60 * 1000;

    const upcoming = tasks.filter(
      (t) =>
        t.status !== "completed" && t.dueDate && t.dueDate <= sevenDaysFromNow,
    );

    // Overdue first, then by due date
    upcoming.sort((a, b) => (a.dueDate ?? 0) - (b.dueDate ?? 0));

    return upcoming;
  },
});
