"use node";

import { action } from "./_generated/server";
import { api, internal as _internal } from "./_generated/api";
import { getClerkClaims } from "./auth";
import { v } from "convex/values";
import { withRetry } from "./lib/withRetry";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internal = _internal as any;

/**
 * Send an SMS via Twilio.
 */
export const sendSMS = action({
  args: {
    contactId: v.id("contacts"),
    to: v.string(),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId,
    });
    if (!org) throw new Error("Organization not found");
    const contact = await ctx.runQuery(api.contacts.get, { id: args.contactId });
    if (!contact) throw new Error("Contact not found");
    const normalizePhone = (phone: string) => phone.replace(/[^0-9]/g, "").replace(/^1(?=[0-9]{10}$)/, "");
    const recipient = normalizePhone(args.to);
    if (!recipient || ![contact.primaryPhone, contact.spousePhone].some(phone => phone && normalizePhone(phone) === recipient)) {
      throw new Error("Choose a phone number on this contact");
    }
    if (contact.unsubscribed) throw new Error("Contact has unsubscribed");

    if (!org.twilioSubAccountSid) {
      throw new Error(
        "SMS not configured. Set up Twilio in organization settings."
      );
    }

    // Get org's phone number
    const phoneNumber = await ctx.runQuery(internal.sms.getOrgPhoneNumber, {
      organizationId: org._id,
    });
    if (!phoneNumber) {
      throw new Error("No phone number provisioned for this organization.");
    }

    // Send via Twilio with retry
    const twilio = (await import("twilio")).default;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!authToken) throw new Error("TWILIO_AUTH_TOKEN is required");

    const client = twilio(org.twilioSubAccountSid, authToken);

    const result = await withRetry(() =>
      client.messages.create({
        from: phoneNumber,
        to: args.to,
        body: args.body,
      })
    );

    // Log communication
    await ctx.runMutation(internal.communications.createRecord, {
      contactId: args.contactId,
      channel: "sms",
      direction: "outbound",
      body: args.body,
      status: "sent",
      externalId: result.sid,
    });

    return { success: true, sid: result.sid };
  },
});

/**
 * Provision a Twilio sub-account for an organization.
 */
export const provisionSubAccount = action({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId, minimum: "admin",
    });
    if (!org) throw new Error("Organization not found");

    if (org.twilioSubAccountSid) {
      return { subAccountSid: org.twilioSubAccountSid };
    }

    const twilio = (await import("twilio")).default;
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!accountSid || !authToken) {
      throw new Error("Twilio credentials not configured");
    }

    const client = twilio(accountSid, authToken);
    const subAccount = await client.api.accounts.create({
      friendlyName: `${org.name} - ${org.subdomain}`,
    });

    await ctx.runMutation(internal.sms.updateOrgTwilio, {
      organizationId: org._id,
      twilioSubAccountSid: subAccount.sid,
    });

    return { subAccountSid: subAccount.sid };
  },
});

/**
 * Search available phone numbers by area code.
 */
export const searchNumbers = action({
  args: { areaCode: v.string() },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");
    await ctx.runQuery(internal.communications.getOrgByClerkId, { clerkOrgId, minimum: "admin" });

    const twilio = (await import("twilio")).default;
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!accountSid || !authToken) {
      throw new Error("Twilio credentials not configured");
    }

    const client = twilio(accountSid, authToken);
    const numbers = await client.availablePhoneNumbers("US").local.list({
      areaCode: parseInt(args.areaCode),
      limit: 10,
      smsEnabled: true,
    });

    return numbers.map((n) => ({
      phoneNumber: n.phoneNumber,
      friendlyName: n.friendlyName,
      locality: n.locality,
      region: n.region,
    }));
  },
});

/**
 * Purchase a phone number for an org.
 */
export const purchaseNumber = action({
  args: { phoneNumber: v.string() },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const clerkOrgId = getClerkClaims(identity).orgId;
    if (!clerkOrgId) throw new Error("No organization selected");

    const org = await ctx.runQuery(internal.communications.getOrgByClerkId, {
      clerkOrgId, minimum: "admin",
    });
    if (!org) throw new Error("Organization not found");

    if (!org.twilioSubAccountSid) {
      throw new Error("Sub-account must be provisioned first");
    }

    const twilio = (await import("twilio")).default;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!authToken) throw new Error("TWILIO_AUTH_TOKEN required");

    const client = twilio(org.twilioSubAccountSid, authToken);
    const purchased = await client.incomingPhoneNumbers.create({
      phoneNumber: args.phoneNumber,
      // Webhook URL for inbound SMS — set to Convex HTTP endpoint
      smsUrl: `${process.env.NEXT_PUBLIC_CONVEX_URL?.replace(".convex.cloud", ".convex.site")}/twilio-webhook`,
      smsMethod: "POST",
    });

    await ctx.runMutation(internal.sms.storePhoneNumber, {
      organizationId: org._id,
      phoneNumber: purchased.phoneNumber,
      twilioPhoneSid: purchased.sid,
    });

    return { phoneNumber: purchased.phoneNumber };
  },
});
