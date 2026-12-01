# Deployment guide — version 0.2.0

Use Node 24, pnpm 10.28.1, and the committed pnpm lockfile. Current local Clerk/Convex configuration targets development. It is not a production release configuration. The security review records what has been verified and what remains: [release review](security-release-review.md).

## Configure the intended environment

Configure preview and production independently. Match the Clerk application, Convex deployment, public frontend URL and webhook destinations. Set secrets in Vercel/Convex secret stores, never source control or chat.

| Location | Required settings for the core paid/email/portal release |
| --- | --- |
| Vercel / frontend build | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` |
| Convex authentication | `CLERK_JWT_ISSUER_DOMAIN`, `CLERK_WEBHOOK_SECRET`; verify the Clerk Convex JWT template/organization claims and membership webhook events |
| Convex billing | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, all approved price IDs below |
| Convex email | `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET` |
| Convex domains/forms | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_CNAME_TARGET`, `TURNSTILE_SECRET_KEY` |
| Convex application | `NEXT_PUBLIC_APP_URL`; `CONVEX_SITE_URL` is supplied by the deployment |

Price catalog keys are `STRIPE_PRICE_SOLO_MONTHLY`, `STRIPE_PRICE_SOLO_ANNUAL`, `STRIPE_PRICE_TEAM_MONTHLY`, `STRIPE_PRICE_TEAM_ANNUAL`, `STRIPE_PRICE_TEAM_SEAT_MONTHLY`, `STRIPE_PRICE_TEAM_SEAT_ANNUAL`, `STRIPE_PRICE_BROKERAGE_MONTHLY`, `STRIPE_PRICE_BROKERAGE_ANNUAL`, `STRIPE_PRICE_BROKERAGE_SEAT_MONTHLY`, and `STRIPE_PRICE_BROKERAGE_SEAT_ANNUAL`. They must identify approved recurring prices in the same Stripe account/mode as the secret key. Tier and seat prices come from this server catalog, not browser values.

Leave `ENABLE_DEMO_TOOLS`, `STRIPE_BYPASS_MODE`, and `NEXT_PUBLIC_STRIPE_BYPASS_MODE` unset/false. `PORTAL_PREVIEW_SUBDOMAIN` is development-only. Configure platform administrator claims only for intended administrators. Configure optional Twilio, email/phone verification, Mapbox, and Sentry settings if those features are in launch scope. Social OAuth/publishing, inbox sync, and MLS provider implementations remain incomplete; setting keys alone will not complete them.

Register backend webhook URLs `/clerk-webhook`, `/stripe-webhook`, and `/resend-webhook` on the deployment's `https://<deployment>.convex.site` origin. Include Clerk membership created/updated/deleted events. Configure Turnstile's allowed hostnames. Verify actual domain DNS and SSL via Settings → Domain; legacy client-asserted verification flags are ignored until provider reverification succeeds.

## Validate and release

```sh
pnpm install --frozen-lockfile
pnpm run test:ci
pnpm run audit:production
pnpm run build:ci
```

CI needs the intended public Clerk/Convex build variables. Builds and development use webpack because the upgraded Turbopack font resolver failed with this app's font imports. Restart an existing dev server to switch bundlers; refresh existing browser tabs after provider/backend updates.

Sync development with `pnpm exec convex dev --once`. Deploy the intended backend before its frontend; frontend address imports and new public form actions require matching backend validators/functions. Production deployment uses `pnpm exec convex deploy` in the properly selected project/environment. `pnpm build:vercel` performs that backend deployment and builds the frontend. Review environment selection before running either production command.

Version 0.2.0 mounts the supported rate-limiter component with isolated storage. App schema additions are optional fields, indexes, and the new webhook receipt table; existing documents do not require a destructive schema migration. Existing domain flags need provider reverification. Large contact-index backfills, if added later, require a separate widen/migrate/narrow rollout.

After backend synchronization, load the intended environment into the process and run:

```sh
pnpm verify:backend
pnpm release:check
```

For local inspection only, Node can load ignored `.env.local` using `node --env-file=.env.local scripts/verify-backend.mjs`. `--production` on that script means enforce readiness; it does not switch deployment. The internal readiness query explicitly targets the deployment named in `NEXT_PUBLIC_CONVEX_URL`. It reports missing setting names without revealing values. `release:check` requires those variables in the process environment (Vercel provides them; the standalone Node script does not auto-load `.env.local`). The gate remains unsuccessful while core service settings are missing.

Before production promotion, complete acceptance on a preview with equivalent configuration:

- Sign in, refresh, switch organizations and sign out/in. Check assistant/agent/admin/owner permissions and separately authorized platform admin access.
- Import the reviewed workbook into the intended test organization; verify addresses/tags/notes and repeat with Skip duplicates.
- Complete Stripe test-mode checkout for plans/seats, payment failure, asynchronous payment, portal cancellation, signature rotation and webhook retries. Confirm actual provider status rather than assuming a redirect proves payment.
- Test verified domain/SSL routing, branded QR redirects, lead form challenge/retry/rate limits, consent and authorized email delivery/unsubscribe handling.
- Check monitoring/error capture, operational backup/export and restore procedure, and the deployed public configuration.

No deployment or provider acceptance is implied by a passing compilation or unit suite. Do not mark the release ready until required configured workflows pass.

## Jennifer's import

Reload `/dashboard/contacts/import`, upload the original `SOI Mailing and Email 6.22.26.xlsx`, review the 169-row preview, both addresses and household fields, add the `SOI` batch tag, and retain Skip duplicates. Additional email/phone/family columns map into labeled notes. The development backend now accepts address objects; the previous rejected batch did not create contacts. This review did not retry that live import or send/enroll the contacts.

The private opt-in integration test can be repeated without adding personal data to repository fixtures:

```sh
CONTACT_IMPORT_WORKBOOK='/absolute/path/to/contacts.xlsx' CONTACT_IMPORT_EXPECTED_ROWS=169 pnpm test
```

## Rollback and monitoring

Retain a known-good frontend deployment and the matching backend source/configuration. Frontend rollback does not automatically roll back Convex schema/functions. Reverting code requires checking compatibility with current documents and any additive schema changes; do not narrow fields or delete new tables blindly. Verify the actual backup/restore capabilities for the account before launch.

After deployment, monitor Sentry and Convex function errors, transaction conflicts, webhook failures/retries and provider dashboards. Re-run read-only Convex insights as data grows. The current small development dataset cannot establish capacity for substantially larger imports or tenant lists.

Before enabling writes on an existing deployment, reconcile active Clerk memberships and roles for each organization, including removals. Replay the signed membership events with their original event timestamps. Check an invited member, a demoted admin and a removed member against the Clerk roster. The backend retains an ordering record for each membership, including deletions. Confirm the Convex token includes the organization and role needed for first-time setup.

To normalize legacy contact emails, run the internal mutation `contacts:normalizeLegacyEmails` on the intended deployment with `{"cursor":null}`, then pass each returned cursor until `isDone` is true. Public forms also match active legacy records during rollout. For custom domains configured before provider resource tracking, confirm ownership in the provider dashboard before manually removing the old Cloudflare hostname or Resend domain.
