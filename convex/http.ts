import { tierForPrice } from "./lib/billingCatalog";
import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { Webhook } from "svix";
import { logger } from "./lib/logger";

const http = httpRouter();

http.route({
  path: "/clerk-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
    if (!webhookSecret) {
      logger.error("CLERK_WEBHOOK_SECRET is not set");
      return new Response("Server configuration error", { status: 500 });
    }

    // Verify webhook signature
    const svixId = request.headers.get("svix-id");
    const svixTimestamp = request.headers.get("svix-timestamp");
    const svixSignature = request.headers.get("svix-signature");

    if (!svixId || !svixTimestamp || !svixSignature) {
      return new Response("Missing svix headers", { status: 400 });
    }

    const body = await request.text();

    let event: WebhookEvent;
    try {
      const wh = new Webhook(webhookSecret);
      wh.verify(body, {
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": svixSignature,
      });
      event = JSON.parse(body) as WebhookEvent;
    } catch (err) {
      logger.error("Webhook signature verification failed", { err: String(err) });
      return new Response("Invalid signature", { status: 401 });
    }

    // Route to the appropriate handler
    switch (event.type) {
      case "organization.created":
        await ctx.runMutation(internal.clerkWebhooks.handleOrganizationCreated, {
          clerkOrgId: event.data.id,
          name: event.data.name,
          createdBy: event.data.created_by,
          slug: event.data.slug ?? event.data.id,
        });
        break;

      case "user.created":
        await ctx.runMutation(internal.clerkWebhooks.handleUserCreated, {
          clerkUserId: event.data.id,
          email: event.data.email_addresses?.[0]?.email_address ?? "",
          name: `${event.data.first_name ?? ""} ${event.data.last_name ?? ""}`.trim(),
          phone: event.data.phone_numbers?.[0]?.phone_number,
          imageUrl: event.data.image_url,
        });
        break;

      case "organizationMembership.updated":
      case "organizationMembership.created":
        await ctx.runMutation(
          internal.clerkWebhooks.handleMembershipCreated,
          {
            timestamp: event.timestamp,
            clerkOrgId: event.data.organization.id,
            clerkUserId: event.data.public_user_data.user_id,
            role: event.data.role,
            email: event.data.public_user_data.email_addresses?.[0]?.email_address,
            name: `${event.data.public_user_data.first_name ?? ""} ${event.data.public_user_data.last_name ?? ""}`.trim() || undefined,
            imageUrl: event.data.public_user_data.image_url,
          }
        );
        break;

      case "organizationMembership.deleted":
        await ctx.runMutation(
          internal.clerkWebhooks.handleMembershipDeleted,
          {
            timestamp: event.timestamp,
            clerkOrgId: event.data.organization.id,
            clerkUserId: event.data.public_user_data.user_id,
          }
        );
        break;

      default:
        logger.info(`Unhandled webhook event: ${event.type}`);
    }

    return new Response("OK", { status: 200 });
  }),
});

// ─── Resend Webhook ──────────────────────────────────────────────────
http.route({
  path: "/resend-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
    if (!webhookSecret) {
      logger.error("RESEND_WEBHOOK_SECRET is not set");
      return new Response("Server configuration error", { status: 500 });
    }

    // Verify Resend webhook signature (svix-based, same as Clerk)
    const svixId = request.headers.get("svix-id");
    const svixTimestamp = request.headers.get("svix-timestamp");
    const svixSignature = request.headers.get("svix-signature");

    if (!svixId || !svixTimestamp || !svixSignature) {
      return new Response("Missing svix headers", { status: 400 });
    }

    const body = await request.text();

    let event: WebhookEvent;
    try {
      const wh = new Webhook(webhookSecret);
      wh.verify(body, {
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": svixSignature,
      });
      event = JSON.parse(body) as WebhookEvent;
    } catch (err) {
      logger.error("Resend webhook signature verification failed", { err: String(err) });
      return new Response("Invalid signature", { status: 401 });
    }

    // Map Resend event types to our status values
    const statusMap: Record<string, string> = {
      "email.delivered": "delivered",
      "email.opened": "opened",
      "email.clicked": "clicked",
      "email.bounced": "bounced",
      "email.complained": "complained",
    };

    const status = statusMap[event.type];
    if (status && event.data?.email_id) {
      await ctx.runMutation(internal.communications.updateStatus, {
        externalId: event.data.email_id,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        status: status as any,
      });
    }

    return new Response("OK", { status: 200 });
  }),
});

// ─── Twilio Webhook (Inbound SMS) ────────────────────────────────────
http.route({
  path: "/twilio-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!authToken) {
      logger.error("TWILIO_AUTH_TOKEN is not set");
      return new Response("Server configuration error", { status: 500 });
    }

    // Verify Twilio signature
    const signature = request.headers.get("x-twilio-signature");
    if (!signature) {
      return new Response("Missing Twilio signature", { status: 400 });
    }

    // Parse form body
    const bodyText = await request.text();
    const params = Object.fromEntries(new URLSearchParams(bodyText));

    // Verify Twilio signature using Web Crypto API
    // Twilio signs against the public-facing webhook URL, not the internal Convex URL.
    const siteUrl = process.env.CONVEX_SITE_URL;
    const url = siteUrl ? `${siteUrl}/twilio-webhook` : request.url;
    let dataStr = url;
    const sortedKeys = Object.keys(params).sort();
    for (const key of sortedKeys) {
      dataStr += key + params[key];
    }
    const encoder = new TextEncoder();
    const keyData = encoder.encode(authToken);
    const msgData = encoder.encode(dataStr);
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      "raw",
      keyData,
      { name: "HMAC", hash: "SHA-1" },
      false,
      ["sign"]
    );
    const sig = await globalThis.crypto.subtle.sign("HMAC", cryptoKey, msgData);
    const expectedSignature = btoa(
      String.fromCharCode(...new Uint8Array(sig))
    );

    if (signature !== expectedSignature) {
      logger.error("Twilio webhook signature mismatch");
      return new Response("Invalid signature", { status: 401 });
    }

    if (params.Body && params.From && params.To) {
      await ctx.runMutation(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (internal as any).sms.handleInboundSMS,
        {
          from: params.From,
          to: params.To,
          body: params.Body,
          twilioSid: params.MessageSid ?? "",
        }
      );
    }

    // Respond with empty TwiML to acknowledge
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?><Response></Response>',
      {
        status: 200,
        headers: { "Content-Type": "text/xml" },
      }
    );
  }),
});

// ─── Stripe Webhook ──────────────────────────────────────────────────
http.route({
  path: "/stripe-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!webhookSecret) {
      logger.error("STRIPE_WEBHOOK_SECRET is not set");
      return new Response("Server configuration error", { status: 500 });
    }

    const signature = request.headers.get("stripe-signature");
    if (!signature) {
      return new Response("Missing Stripe signature", { status: 400 });
    }

    const body = await request.text();

    // Verify Stripe webhook signature using Web Crypto API
    // Stripe signature header format: t=timestamp,v1=signature
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let event: any;
    try {
      const parts = signature.split(",");
      const timestampPart = parts.find((p) => p.startsWith("t="));
      const signatures = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
      if (!timestampPart || signatures.length === 0) {
        throw new Error("Invalid signature header format");
      }
      const timestamp = timestampPart.slice(2);
      if (!/^\d+$/.test(timestamp)) throw new Error("Invalid timestamp");

      // Stripe signs: "timestamp.body"
      const signedPayload = `${timestamp}.${body}`;
      const encoder = new TextEncoder();
      // Stripe webhook secrets start with "whsec_", the key is the full secret
      const keyData = encoder.encode(webhookSecret);
      const cryptoKey = await globalThis.crypto.subtle.importKey(
        "raw",
        keyData,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
      );
      const sig = await globalThis.crypto.subtle.sign(
        "HMAC",
        cryptoKey,
        encoder.encode(signedPayload)
      );
      const computedSig = Array.from(new Uint8Array(sig))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      if (!signatures.includes(computedSig)) {
        throw new Error("Signature mismatch");
      }

      // Verify timestamp is within tolerance (5 minutes)
      const now = Math.floor(Date.now() / 1000);
      if (Math.abs(now - parseInt(timestamp)) > 300) {
        throw new Error("Timestamp outside tolerance");
      }

      event = JSON.parse(body);
    } catch (err) {
      logger.error("Stripe webhook signature verification failed", { err: String(err) });
      return new Response("Invalid signature", { status: 401 });
    }

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object;
        const orgId = session.metadata?.organizationId;
        if (orgId) {
          // Determine tier from the price
          const tier = session.metadata?.tier;
          if (!["solo", "team", "brokerage"].includes(tier)) return new Response("Unknown subscription plan", { status: 400 });
          await ctx.runMutation(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (internal as any).stripe.handleCheckoutCompleted,
            {
              eventId: event.id,
              organizationId: orgId,
              stripeCustomerId: session.customer,
              stripeSubscriptionId: session.subscription,
              paymentConfirmed: session.payment_status === "paid" || session.payment_status === "no_payment_required",
              tier,
            }
          );
        }
        break;
      }

      case "invoice.paid": {
        const invoice = event.data.object;
        await ctx.runMutation(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).stripe.handleInvoicePaid,
          { stripeCustomerId: invoice.customer, eventId: event.id }
        );
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object;
        await ctx.runMutation(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).stripe.handlePaymentFailed,
          { stripeCustomerId: invoice.customer, eventId: event.id }
        );
        break;
      }

      case "customer.subscription.updated": {
        const subscription = event.data.object;
        await ctx.runMutation(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).stripe.handleSubscriptionUpdated,
          {
            eventId: event.id,
            stripeSubscriptionId: subscription.id,
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
            tier: (subscription.items?.data ?? []).map((item: { price: { id: string } }) => tierForPrice(item.price.id)).find(Boolean),
          }
        );
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object;
        await ctx.runMutation(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (internal as any).stripe.handleSubscriptionDeleted,
          { stripeSubscriptionId: subscription.id, eventId: event.id }
        );
        break;
      }

      default:
        logger.info(`Unhandled Stripe event: ${event.type}`);
    }

    return new Response("OK", { status: 200 });
  }),
});

// ─── QR Code Scan Handler ───────────────────────────────────────────
http.route({
  pathPrefix: "/qr/",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const pathParts = url.pathname.split("/");
    const code = pathParts[pathParts.length - 1];

    if (!code) {
      return new Response("Invalid QR code", { status: 400 });
    }

    const ip =
      request.headers.get("x-forwarded-for") ??
      request.headers.get("x-real-ip") ??
      "unknown";
    const allowed = await ctx.runMutation(internal.rateLimit.checkQrScan, {
      key: `qr:${ip}`,
    });
    if (!allowed) {
      return new Response("Rate limit exceeded", { status: 429 });
    }

    // Look up and increment scan count
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const qr = await ctx.runMutation((internal as any).qrcodes.getByCode, {
      code,
    });

    if (!qr) {
      return new Response("QR code not found", { status: 404 });
    }

    // Redirect to destination
    return new Response(null, {
      status: 302,
      headers: { Location: qr.destinationUrl },
    });
  }),
});

type WebhookEvent = {
  timestamp: number;
  type: string;
  // Provider webhook payloads are validated by the signed provider envelope.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
};

export default http;
