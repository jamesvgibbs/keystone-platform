"use node";

import { verifiedEmail } from "./lib/verifiedDomains";
import { action } from "./_generated/server";
import { internal, api } from "./_generated/api";
import { getClerkClaims } from "./auth";
import { v } from "convex/values";
import { withRetry } from "./lib/withRetry";

/**
 * Send an email via Resend and log it as a communication.
 */
export const sendEmail = action({
  args: {
    contactId: v.id("contacts"),
    to: v.string(),
    cc: v.optional(v.string()),
    subject: v.string(),
    body: v.string(), // HTML body
  },
  handler: async (ctx, args) => {
    // Verify auth
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");

    // Get org for from address
    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId,
    });
    if (!org) throw new Error("Organization not found");
    const contact = await ctx.runQuery(api.contacts.get, { id: args.contactId });
    if (!contact) throw new Error("Contact not found");
    if (contact.unsubscribed) throw new Error("Contact has unsubscribed");

    const addresses = [contact.primaryEmail, contact.spouseEmail].map(email => email?.trim().toLowerCase()).filter(Boolean);
    if ([args.to, args.cc].some(email => email !== undefined && !addresses.includes(email.trim().toLowerCase()))) {
      throw new Error("Choose an email address on this contact");
    }

    // Build from address
    let from = `${org.name} <${org.subdomain}@mail.realplatform.com>`;
    if (verifiedEmail(org) && org.customDomain) {
      from = `${org.name} <noreply@${org.customDomain}>`;
    }

    // Import Resend dynamically (Node.js action)
    const { Resend } = await import("resend");
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) throw new Error("RESEND_API_KEY is not set");
    const resend = new Resend(apiKey);

    // Send via Resend with retry
    const result = await withRetry(async () => {
      const emailOptions: {
        from: string;
        to: string[];
        cc?: string[];
        subject: string;
        html: string;
      } = {
        from,
        to: [args.to],
        subject: args.subject,
        html: args.body,
      };
      if (args.cc) {
        emailOptions.cc = [args.cc];
      }
      return resend.emails.send(emailOptions);
    });

    const externalId =
      result.data && "id" in result.data ? result.data.id : undefined;

    // Create communication record
    await ctx.runMutation(internal.communications.createRecord, {
      contactId: args.contactId,
      channel: "email",
      direction: "outbound",
      subject: args.subject,
      body: args.body,
      status: "sent",
      externalId: externalId ?? undefined,
    });

    return { success: true, messageId: externalId };
  },
});
