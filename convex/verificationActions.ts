"use node";

import { action, internalAction } from "./_generated/server";
import { internal as _internalApi } from "./_generated/api";
import { getClerkClaims } from "./auth";
import { v } from "convex/values";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internal = _internalApi as any;

/**
 * Verify an email address using ZeroBounce API.
 * Currently uses mock responses since API keys are not yet configured.
 */
export const verifyEmail = action({
  args: {
    contactId: v.id("contacts"),
    field: v.union(v.literal("primaryEmail"), v.literal("spouseEmail")),
    email: v.string(),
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
    const contact = await ctx.runQuery(internal.verification.getContactInternal, { contactId: args.contactId });
    if (!contact || contact.deletedAt || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }

    let status: "valid" | "invalid" | "catch_all" | "unknown" | "spamtrap" =
      "valid";
    let rawResponse: Record<string, unknown> = {};

    const apiKey = process.env.ZEROBOUNCE_API_KEY;

    if (apiKey) {
      // Real ZeroBounce API call
      try {
        const response = await fetch(
          `https://api.zerobounce.net/v2/validate?api_key=${encodeURIComponent(apiKey)}&email=${encodeURIComponent(args.email)}`
        );
        const data = await response.json();
        rawResponse = data;

        switch (data.status) {
          case "valid":
            status = "valid";
            break;
          case "invalid":
            status = "invalid";
            break;
          case "catch-all":
            status = "catch_all";
            break;
          case "spamtrap":
            status = "spamtrap";
            break;
          default:
            status = "unknown";
        }
      } catch {
        // Fall through to mock
        status = "unknown";
      }
    } else {
      // Mock response for development
      rawResponse = {
        mock: true,
        email: args.email,
        status: "valid",
        sub_status: "",
        free_email: args.email.includes("gmail") || args.email.includes("yahoo"),
        did_you_mean: null,
      };

      // Simulate realistic results
      if (args.email.includes("invalid") || args.email.includes("bad")) {
        status = "invalid";
      } else if (args.email.includes("catch")) {
        status = "catch_all";
      } else if (args.email.includes("spam") || args.email.includes("trap")) {
        status = "spamtrap";
      } else {
        status = "valid";
      }
    }

    if (!apiKey && process.env.ENABLE_DEMO_TOOLS !== "true") {
      status = "unknown";
      rawResponse = { configured: false };
    }
    // Store the result
    await ctx.runMutation(internal.verification.storeResult, {
      organizationId: org._id,
      contactId: args.contactId,
      field: args.field,
      value: args.email,
      provider: apiKey ? "zerobounce" : "mock",
      status,
      rawResponse,
    });

    return { status, email: args.email };
  },
});

/**
 * Verify a phone number using Numverify API.
 * Currently uses mock responses since API keys are not yet configured.
 */
export const verifyPhone = action({
  args: {
    contactId: v.id("contacts"),
    field: v.union(v.literal("primaryPhone"), v.literal("spousePhone")),
    phone: v.string(),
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
    const contact = await ctx.runQuery(internal.verification.getContactInternal, { contactId: args.contactId });
    if (!contact || contact.deletedAt || contact.organizationId !== org._id) {
      throw new Error("Contact not found");
    }

    let status: "valid" | "invalid" | "unknown" = "valid";
    let lineType: "mobile" | "landline" | "voip" | "unknown" = "mobile";
    let carrier = "Unknown";
    let rawResponse: Record<string, unknown> = {};

    const apiKey = process.env.NUMVERIFY_API_KEY;

    if (apiKey) {
      // Real Numverify API call
      try {
        const cleanPhone = args.phone.replace(/\D/g, "");
        const response = await fetch(
          `https://apilayer.net/api/validate?access_key=${encodeURIComponent(apiKey)}&number=${encodeURIComponent(cleanPhone)}&country_code=US`
        );
        const data = await response.json();
        rawResponse = data;

        status = data.valid ? "valid" : "invalid";
        lineType = data.line_type === "mobile"
          ? "mobile"
          : data.line_type === "landline"
            ? "landline"
            : data.line_type === "voip"
              ? "voip"
              : "unknown";
        carrier = data.carrier || "Unknown";
      } catch {
        status = "unknown";
        lineType = "unknown";
      }
    } else {
      // Mock response for development
      const cleanPhone = args.phone.replace(/\D/g, "");
      const lastDigit = parseInt(cleanPhone.slice(-1), 10);

      // Simulate: even last digit = mobile, odd = landline, ends in 0 = voip
      if (lastDigit === 0) {
        lineType = "voip";
        carrier = "Google Voice";
      } else if (lastDigit % 2 === 0) {
        lineType = "mobile";
        carrier = "AT&T Mobility";
      } else {
        lineType = "landline";
        carrier = "CenturyLink";
      }

      status = cleanPhone.length >= 10 ? "valid" : "invalid";

      rawResponse = {
        mock: true,
        number: args.phone,
        valid: status === "valid",
        line_type: lineType,
        carrier,
        country_code: "US",
      };
    }

    if (!apiKey && process.env.ENABLE_DEMO_TOOLS !== "true") {
      status = "unknown";
      lineType = "unknown";
      carrier = "Unknown";
      rawResponse = { configured: false };
    }
    // Store the result
    await ctx.runMutation(internal.verification.storeResult, {
      organizationId: org._id,
      contactId: args.contactId,
      field: args.field,
      value: args.phone,
      provider: apiKey ? "numverify" : "mock",
      status,
      lineType,
      carrier,
      rawResponse,
    });

    return { status, lineType, carrier, phone: args.phone };
  },
});

/**
 * Internal variant of verifyEmail — accepts organizationId directly.
 * Used by batchVerify and reVerifyStale (no auth check needed).
 */
export const internalVerifyEmail = internalAction({
  args: {
    contactId: v.id("contacts"),
    organizationId: v.id("organizations"),
    field: v.union(v.literal("primaryEmail"), v.literal("spouseEmail")),
    email: v.string(),
  },
  handler: async (ctx, args) => {
    let status: "valid" | "invalid" | "catch_all" | "unknown" | "spamtrap" =
      "valid";
    let rawResponse: Record<string, unknown> = {};

    const apiKey = process.env.ZEROBOUNCE_API_KEY;

    if (apiKey) {
      try {
        const response = await fetch(
          `https://api.zerobounce.net/v2/validate?api_key=${encodeURIComponent(apiKey)}&email=${encodeURIComponent(args.email)}`
        );
        const data = await response.json();
        rawResponse = data;

        switch (data.status) {
          case "valid":
            status = "valid";
            break;
          case "invalid":
            status = "invalid";
            break;
          case "catch-all":
            status = "catch_all";
            break;
          case "spamtrap":
            status = "spamtrap";
            break;
          default:
            status = "unknown";
        }
      } catch {
        status = "unknown";
      }
    } else {
      rawResponse = {
        mock: true,
        email: args.email,
        status: "valid",
        sub_status: "",
        free_email: args.email.includes("gmail") || args.email.includes("yahoo"),
        did_you_mean: null,
      };

      if (args.email.includes("invalid") || args.email.includes("bad")) {
        status = "invalid";
      } else if (args.email.includes("catch")) {
        status = "catch_all";
      } else if (args.email.includes("spam") || args.email.includes("trap")) {
        status = "spamtrap";
      } else {
        status = "valid";
      }
    }

    if (!apiKey && process.env.ENABLE_DEMO_TOOLS !== "true") {
      status = "unknown";
      rawResponse = { configured: false };
    }
    await ctx.runMutation(internal.verification.storeResult, {
      organizationId: args.organizationId,
      contactId: args.contactId,
      field: args.field,
      value: args.email,
      provider: apiKey ? "zerobounce" : "mock",
      status,
      rawResponse,
    });

    return { status, email: args.email };
  },
});

/**
 * Internal variant of verifyPhone — accepts organizationId directly.
 * Used by batchVerify and reVerifyStale (no auth check needed).
 */
export const internalVerifyPhone = internalAction({
  args: {
    contactId: v.id("contacts"),
    organizationId: v.id("organizations"),
    field: v.union(v.literal("primaryPhone"), v.literal("spousePhone")),
    phone: v.string(),
  },
  handler: async (ctx, args) => {
    let status: "valid" | "invalid" | "unknown" = "valid";
    let lineType: "mobile" | "landline" | "voip" | "unknown" = "mobile";
    let carrier = "Unknown";
    let rawResponse: Record<string, unknown> = {};

    const apiKey = process.env.NUMVERIFY_API_KEY;

    if (apiKey) {
      try {
        const cleanPhone = args.phone.replace(/\D/g, "");
        const response = await fetch(
          `https://apilayer.net/api/validate?access_key=${encodeURIComponent(apiKey)}&number=${encodeURIComponent(cleanPhone)}&country_code=US`
        );
        const data = await response.json();
        rawResponse = data;

        status = data.valid ? "valid" : "invalid";
        lineType = data.line_type === "mobile"
          ? "mobile"
          : data.line_type === "landline"
            ? "landline"
            : data.line_type === "voip"
              ? "voip"
              : "unknown";
        carrier = data.carrier || "Unknown";
      } catch {
        status = "unknown";
        lineType = "unknown";
      }
    } else {
      const cleanPhone = args.phone.replace(/\D/g, "");
      const lastDigit = parseInt(cleanPhone.slice(-1), 10);

      if (lastDigit === 0) {
        lineType = "voip";
        carrier = "Google Voice";
      } else if (lastDigit % 2 === 0) {
        lineType = "mobile";
        carrier = "AT&T Mobility";
      } else {
        lineType = "landline";
        carrier = "CenturyLink";
      }

      status = cleanPhone.length >= 10 ? "valid" : "invalid";

      rawResponse = {
        mock: true,
        number: args.phone,
        valid: status === "valid",
        line_type: lineType,
        carrier,
        country_code: "US",
      };
    }

    if (!apiKey && process.env.ENABLE_DEMO_TOOLS !== "true") {
      status = "unknown";
      lineType = "unknown";
      carrier = "Unknown";
      rawResponse = { configured: false };
    }
    await ctx.runMutation(internal.verification.storeResult, {
      organizationId: args.organizationId,
      contactId: args.contactId,
      field: args.field,
      value: args.phone,
      provider: apiKey ? "numverify" : "mock",
      status,
      lineType,
      carrier,
      rawResponse,
    });

    return { status, lineType, carrier, phone: args.phone };
  },
});

/**
 * Batch verify contacts (for CSV imports).
 * Processes in batches of 10 with delays to respect rate limits.
 */
export const batchVerify = internalAction({
  args: {
    contactIds: v.array(v.id("contacts")),
    organizationId: v.id("organizations"),
  },
  handler: async (ctx, args) => {
    const BATCH_SIZE = 10;
    const DELAY_MS = 2000; // 2 seconds between batches

    let processed = 0;
    let errors = 0;

    for (let i = 0; i < args.contactIds.length; i += BATCH_SIZE) {
      const batch = args.contactIds.slice(i, i + BATCH_SIZE);

      for (const contactId of batch) {
        try {
          const contact = await ctx.runQuery(
            internal.verification.getContactInternal,
            { contactId }
          );

          if (!contact) continue;

          // Verify primary email
          if (contact.primaryEmail) {
            await ctx.runAction(
              internal.verificationActions.internalVerifyEmail,
              {
                contactId,
                organizationId: args.organizationId,
                field: "primaryEmail" as const,
                email: contact.primaryEmail,
              }
            );
          }

          // Verify primary phone
          if (contact.primaryPhone) {
            await ctx.runAction(
              internal.verificationActions.internalVerifyPhone,
              {
                contactId,
                organizationId: args.organizationId,
                field: "primaryPhone" as const,
                phone: contact.primaryPhone,
              }
            );
          }

          processed++;
        } catch {
          errors++;
        }
      }

      // Delay between batches
      if (i + BATCH_SIZE < args.contactIds.length) {
        await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
      }
    }

    return { processed, errors, total: args.contactIds.length };
  },
});

/**
 * Re-verify stale verifications (quarterly cron).
 */
export const reVerifyStale = internalAction({
  args: {},
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: async (ctx): Promise<any> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const stale: any[] = await ctx.runQuery(
      internal.verification.getStaleVerifications,
      { limit: 50 }
    );

    let reVerified = 0;

    for (const record of stale) {
      try {
        const isEmail =
          record.field === "primaryEmail" || record.field === "spouseEmail";

        if (isEmail) {
          await ctx.runAction(
            internal.verificationActions.internalVerifyEmail,
            {
              contactId: record.contactId,
              organizationId: record.organizationId,
              field: record.field,
              email: record.value,
            }
          );
        } else {
          await ctx.runAction(
            internal.verificationActions.internalVerifyPhone,
            {
              contactId: record.contactId,
              organizationId: record.organizationId,
              field: record.field,
              phone: record.value,
            }
          );
        }
        reVerified++;
      } catch {
        // Continue with remaining records
      }
    }

    return { reVerified, total: stale.length };
  },
});
