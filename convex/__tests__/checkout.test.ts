import { afterEach, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import { createTestConvex, createTestOrg, makeIdentity } from "./helpers.test";
const mocks = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("stripe", () => ({ default: class { billingPortal = { sessions: { create: async () => ({ url: "https://billing.example.test" }) } }; checkout = { sessions: { create: mocks.create } }; } }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
it("uses server-approved prices and carries the selected tier into both Stripe metadata envelopes", async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "test");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
  vi.stubEnv("STRIPE_PRICE_TEAM_ANNUAL", "price_team");
  vi.stubEnv("STRIPE_PRICE_TEAM_SEAT_ANNUAL", "price_seat");
  mocks.create.mockResolvedValue({ url: "https://checkout.stripe.test/session" });
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "checkout" });
  const user = t.withIdentity(makeIdentity("checkout"));
  await user.action(api.stripeActions.createCheckoutSession, { tier: "team", isAnnual: true, seatCount: 3 });
  const payload = mocks.create.mock.calls[0][0];
  expect(payload.metadata.tier).toBe("team");
  expect(payload.subscription_data.metadata.tier).toBe("team");
  expect(payload.line_items).toEqual([{ price: "price_team", quantity: 1 }, { price: "price_seat", quantity: 2 }]);
});

it("directs an existing subscriber to the billing portal", async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "test");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
  const t = createTestConvex();
  const org = await createTestOrg(t, { clerkOrgId: "subscribed" });
  await t.run(ctx => ctx.db.patch(org, { status: "active", stripeCustomerId: "cus_test", stripeSubscriptionId: "sub_test" }));
  const result = await t.withIdentity(makeIdentity("subscribed")).action(api.stripeActions.createCheckoutSession, { tier: "team" });
  expect(result.url).toBe("https://billing.example.test");
  expect(mocks.create).not.toHaveBeenCalled();
});
