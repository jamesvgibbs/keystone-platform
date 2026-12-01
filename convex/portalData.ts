import { internal } from "./_generated/api";
import { findPublicContactByEmail, validatePublicContact, verifyPublicChallenge, limitPublicSubmission } from "./lib/publicForms";
import { query, action, internalMutation } from "./_generated/server";
import { v } from "convex/values";

/**
 * Get public website settings for an org (used by portal pages).
 * No auth required — this is public-facing data.
 */
export const getWebsiteSettings = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.status === "canceled") return null;

    return {
      _id: org._id,
      name: org.name,
      subdomain: org.subdomain,
      customDomain: org.customDomain ?? null,
      logoUrl: org.logoUrl ?? null,
      primaryColor: org.primaryColor ?? "#2563eb",
      secondaryColor: org.secondaryColor ?? "#1e40af",
      agentPhoto: org.agentPhoto ?? null,
      agentBio: org.agentBio ?? null,
      agentLicense: org.agentLicense ?? null,
      agentBrokerage: org.agentBrokerage ?? null,
      heroImageUrl: org.heroImageUrl ?? null,
      heroHeadline: org.heroHeadline ?? null,
      heroSubheadline: org.heroSubheadline ?? null,
      testimonials: org.testimonials ?? [],
      blogEnabled: org.blogEnabled ?? false,
      socialLinks: org.socialLinks ?? null,
      physicalAddress: org.physicalAddress ?? null,
    };
  },
});

/**
 * Create a contact from the public portal contact form.
 * No Clerk auth required — creates a lead from a website visitor.
 */
export const submitContactForm = action({
  args: { ...{
    organizationId: v.id("organizations"),
    name: v.string(),
    email: v.string(),
    phone: v.optional(v.string()),
    message: v.optional(v.string()),
    honeypot: v.optional(v.string()),
  }, challengeToken: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ success: boolean }> => {
    if (args.honeypot) return { success: true };
    validatePublicContact(args);
    await verifyPublicChallenge(args.challengeToken, "contact");
    const { challengeToken: _challengeToken, ...submission } = args;
    await ctx.runMutation(internal.portalData.storeContactForm, submission);
    return { success: true };
  },
});

export const storeContactForm = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    name: v.string(),
    email: v.string(),
    phone: v.optional(v.string()),
    message: v.optional(v.string()),
    honeypot: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.honeypot) { return null; }

    validatePublicContact(args);
    await limitPublicSubmission(ctx, args.organizationId, args.email);

    // Validate the org exists
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.status === "canceled") {
      throw new Error("Organization not found");
    }

    // Check for existing contact with this email
    const existing = await findPublicContactByEmail(ctx, args.organizationId, args.email);

    if (existing) {
      await ctx.db.insert("communications", {
        organizationId: args.organizationId, contactId: existing._id,
        channel: "note", direction: "inbound", body: `[Website inquiry]: ${args.message ?? ""}`, createdAt: Date.now(),
      });
      return existing._id;
    }

    // Create new contact
    return await ctx.db.insert("contacts", {
      organizationId: args.organizationId,
      primaryName: args.name.trim(),
      primaryEmail: args.email.trim().toLowerCase(),
      primaryPhone: args.phone,
      source: "website",
      notes: args.message
        ? `[Website inquiry]: ${args.message}`
        : undefined,
      createdAt: Date.now(),
    });
  },
});
