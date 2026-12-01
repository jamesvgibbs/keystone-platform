import { afterEach, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("enforces assistant read-only access and prevents agents changing workspace settings", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "roles", ownerId: "owner" });
  await t.run(async (ctx) => {
    for (const [id, role] of [["reader", "assistant"], ["writer", "agent"]] as const) {
      await ctx.db.insert("users", { clerkUserId: id, organizationId: org, role, email: `${id}@example.test`, name: id, createdAt: Date.now() });
    }
  });
  const reader = t.withIdentity(makeIdentity("roles", "reader"));
  expect(await reader.query(api.contacts.list, {})).toEqual([]);
  await expect(reader.mutation(api.contacts.create, { primaryName: "Forbidden" })).rejects.toThrow("Forbidden");
  await expect(reader.mutation(api.contactImport.importBatch, { contacts: [{ primaryName: "Forbidden" }], duplicateAction: "skip" })).rejects.toThrow("Forbidden");
  await expect(reader.action(api.communicationActions.sendEmail, { contactId: await t.run((ctx) => ctx.db.insert("contacts", { organizationId: org, primaryName: "Existing", createdAt: Date.now() })), to: "a@example.test", subject: "Test", body: "Test" })).rejects.toThrow("Forbidden");
  const agent = t.withIdentity(makeIdentity("roles", "writer"));
  await agent.mutation(api.contacts.create, { primaryName: "Allowed" });
  await expect(agent.mutation(api.websiteSettings.updateBranding, { agentBio: "Forbidden" })).rejects.toThrow("Forbidden");
  await expect(t.withIdentity(makeIdentity("roles", "unknown")).mutation(api.contacts.create, { primaryName: "Forbidden" })).rejects.toThrow("Forbidden");
});

it("does not let an invited member bootstrap an owner role", async () => {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "roles", ownerId: "owner" });
  await expect(t.withIdentity(makeIdentity("roles", "invitee")).mutation(api.organizations.bootstrapFromIdentity, { name: "Existing" })).rejects.toThrow("Membership is not synchronized");
});

it("requires a server-verified bot challenge before storing a public inquiry", async () => {
  vi.stubEnv("TURNSTILE_SECRET_KEY", "test-secret");
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: false }), { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  const t = createTestConvex();
  const org = await createTestOrg(t);
  const submission = { organizationId: org, name: "Visitor", email: "visitor@example.test", challengeToken: "invalid" };
  await expect(t.action(api.portalData.submitContactForm, submission)).rejects.toThrow("Verification failed");
  expect(await t.run((ctx) => ctx.db.query("contacts").collect())).toHaveLength(0);
  fetch.mockResolvedValue(new Response(JSON.stringify({ success: true, action: "contact" }), { status: 200 }));
  expect(await t.action(api.portalData.submitContactForm, { ...submission, challengeToken: "valid" })).toEqual({ success: true });
  expect(await t.run((ctx) => ctx.db.query("contacts").collect())).toHaveLength(1);
});

it("rate-limits public writes and does not append arbitrary input to existing notes", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t);
  const args = { organizationId: org, name: "Visitor", email: "visitor@example.test", message: "Hello" };
  await t.mutation(internal.portalData.storeContactForm, args);
  await t.mutation(internal.portalData.storeContactForm, args);
  await t.mutation(internal.portalData.storeContactForm, args);
  await expect(t.mutation(internal.portalData.storeContactForm, args)).rejects.toThrow("Too many submissions");
  const contacts = await t.run((ctx) => ctx.db.query("contacts").collect());
  expect(contacts).toHaveLength(1);
  expect(contacts[0].notes).toBe("[Website inquiry]: Hello");
  expect(await t.run((ctx) => ctx.db.query("communications").collect())).toHaveLength(2);
});

it("prevents stale provider verification from validating a replaced domain", async () => {
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "domain" });
  const owner = t.withIdentity(makeIdentity("domain"));
  await owner.mutation(api.domains.setCustomDomain, { domain: "new.example.test" });
  await expect(t.mutation(internal.domains.applyProviderStatus, { organizationId: org, expectedDomain: "old.example.test", customDomainVerified: true })).rejects.toThrow("domain changed");
});

it("rejects stale membership updates after a deletion", async () => {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "ordered" });
  const membership = { clerkOrgId: "ordered", clerkUserId: "member" };
  await t.mutation(internal.clerkWebhooks.handleMembershipCreated, { ...membership, timestamp: 100, role: "org:admin" });
  await t.mutation(internal.clerkWebhooks.handleMembershipDeleted, { ...membership, timestamp: 200 });
  await t.mutation(internal.clerkWebhooks.handleMembershipCreated, { ...membership, timestamp: 101, role: "org:admin" });
  expect(await t.run(ctx => ctx.db.query("users").withIndex("by_clerkUserId", q => q.eq("clerkUserId", "member")).first())).toBeNull();
});
