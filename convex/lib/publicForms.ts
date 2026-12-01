import type { Id } from "../_generated/dataModel";

import { RateLimiter, MINUTE } from "@convex-dev/rate-limiter";
import { components } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";

export function validatePublicContact(args: { name: string; email: string; phone?: string; message?: string }) {
  if (!args.name.trim() || args.name.length > 200) throw new Error("Enter a name of at most 200 characters");
  if (args.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args.email.trim())) throw new Error("Invalid email format");
  if ((args.phone?.length ?? 0) > 50 || (args.message?.length ?? 0) > 4000) throw new Error("Submission is too long");
}

export async function verifyPublicChallenge(token: string | undefined, action: string) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) throw new Error("This form is temporarily unavailable. Please contact the agent directly.");
  if (!token || token.length > 2048) throw new Error("Complete the verification and try again");
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST", body: new URLSearchParams({ secret, response: token }),
  });
  const result = await response.json() as { success?: boolean; action?: string };
  if (!response.ok || !result.success || result.action !== action) throw new Error("Verification failed. Please try again.");
}

export const submissionLimits = new RateLimiter(components.rateLimiter, {
  qrScan: { kind: "fixed window", rate: 30, period: MINUTE },
  publicOrganization: { kind: "fixed window", rate: 100, period: 10 * MINUTE },
  publicEmail: { kind: "fixed window", rate: 3, period: 10 * MINUTE },
});

export async function limitPublicSubmission(ctx: MutationCtx, organizationId: string, email: string) {
  const organization = await submissionLimits.limit(ctx, "publicOrganization", { key: organizationId });
  if (!organization.ok) throw new Error("Too many submissions. Please try again later.");
  const address = await submissionLimits.limit(ctx, "publicEmail", { key: `${organizationId}:${email.trim().toLowerCase()}` });
  if (!address.ok) throw new Error("Too many submissions. Please try again later.");
}

/** Older contacts can have mixed-case addresses. Ignore soft-deleted records. */
export async function findPublicContactByEmail(ctx: MutationCtx, organizationId: Id<"organizations">, email: string) {
  const normalized = email.trim().toLowerCase();
  const exact = await ctx.db.query("contacts").withIndex("by_organizationId_email", q =>
    q.eq("organizationId", organizationId).eq("primaryEmail", normalized)
  ).filter(q => q.eq(q.field("deletedAt"), undefined)).first();
  if (exact) return exact;
  for await (const contact of ctx.db.query("contacts").withIndex("by_organizationId", q => q.eq("organizationId", organizationId))) {
    if (!contact.deletedAt && contact.primaryEmail?.trim().toLowerCase() === normalized) return contact;
  }
  return null;
}
