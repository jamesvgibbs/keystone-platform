# Version 0.2.0 security and release review

Reviewed 2026-10-17. The identified code blockers have fixes and regression coverage. **Production rollout remains blocked by missing service configuration and acceptance testing on the intended production deployment.** Only the configured development Convex backend was synchronized. No production deployment, contact import, payment, email, or SMS was performed.

## Code fixes

- **Login/runtime:** one root Clerk provider; authenticated Convex providers on dashboard/admin/portal routes. Missing Convex configuration renders a setup error without mounting consumers. Session gates prevent protected queries from starting before authentication. A regression test uses the real Convex provider/hooks, rather than mocking away their context requirement.
- **Tenant permissions:** write handlers enforce database roles through `getWritableOrg`; assistants cannot write, settings require admin, and billing requires owner. Unknown members cannot use signed organization claims to grant themselves write access. Clerk membership role changes/removals are handled and scoped to their organization. Admin pages use protected public wrappers; platform admin has an independent guard.
- **Public forms:** server-verified Turnstile challenges, transactional limits per organization/email via the supported `@convex-dev/rate-limiter` component, bounded validated inputs, normalized lead emails, and explicit marketing consent before open-house drip enrollment. Inquiries become communication records instead of unbounded appends to existing contact notes. Failed submissions obtain a fresh challenge. Open-house context comes from a real QR record.
- **Domains/portals:** Cloudflare and Resend are called server-side. Only provider-confirmed website/SSL or email status can mark a domain verified. Provenance fields prevent trusting legacy client-asserted flags; those domains require reverification. Expected-domain checks reject stale provider responses. Portal tenants resolve from registered subdomains or verified hostnames, and branded QR paths forward to the configured backend.
- **Billing:** approved server-side tier/interval/seat catalog, owner authorization, selected-tier metadata, idempotent customer creation, explicit return URL, payment-confirmed activation, retry deduplication, rotated webhook signatures, and numeric/tolerant timestamps. Missing credentials cannot activate a subscription. Demo bypass requires explicit backend flags and is disabled by default.
- **Private data:** public account queries omit OAuth secrets; account changes enforce ownership. Outbound messages and verification enforce contact tenancy; unsubscribe checks apply before outreach. Deleted portal contacts cannot authenticate. Rich HTML is sanitized at email/blog rendering sinks.
- **Operational honesty:** demo tools are internal/owner restricted and disabled by default. Unconfigured verification returns unknown. Placeholder social publishing/email sync cannot report production success. The MLS settings connection tester no longer simulates a successful connection.
- **Compatibility:** fixed Svix 2 verified-payload handling, QR prefix routing, contact import address validators, New Contact query parameters, and a concrete New Template route. Added frontend/backend version compatibility and configuration checks.

## Remaining production requirements

The inspected development backend has Clerk JWT/webhook configuration, but lacks the settings below. Production settings were not inspected; they must be validated separately.

| Requirement | Next step |
| --- | --- |
| Correct target and application URL | Configure matching Vercel and Convex environments, HTTPS application URL, and production Clerk keys/claims. Run the release checks against the intended target. |
| Billing | Configure Stripe keys/webhook secret and all approved monthly/annual base and seat prices. Complete test-mode checkout, invoice, cancellation, and retry acceptance before live payments. |
| Public lead forms | Configure Turnstile public site key in the frontend and secret in Convex; register the deployed hostnames. Test success, rejection, expiry/retry, and transactional limits. |
| Outbound email | Configure Resend API/webhook credentials, verify the actual sending domain, and test delivery/unsubscribe behavior with authorized test recipients. |
| Custom domains | Configure Cloudflare API token, zone and CNAME target; configure DNS and complete provider/SSL verification. Reverify legacy domain flags before use. |
| Optional integrations | MLS, social OAuth/publishing, and inbox sync contain unfinished provider implementations. Do not advertise these as functioning integrations. Twilio/verification services also need their own credentials and acceptance if included in launch scope. |
| Production operations | Verify webhooks, multi-organization switching, backups/restore, monitoring, and intended deployment environment. Compile/tests alone do not establish these properties. |

Put secrets in the platform secret stores; never commit them or paste them into review reports. `pnpm release:check` reports setting names only and exits unsuccessfully when required configuration is absent. It does not replace integration acceptance testing.

## Jennifer's import

Her original workbook remains unchanged and outside the repository. It contains **169 contacts and 23 columns**. Primary/household names combine correctly, both mailing addresses map to structured fields, and additional emails, phones, and family details remain in labeled notes. SOI is an explicit batch tag; later non-SOI imports need not receive it.

The importer accepts CSV/XLSX, validates headers/rows/file size, previews mappings, imports in bounded batches, normalizes email/phone matching, detects conflicting matches, and updates its duplicate lookup after each write. Exact normalized name plus mailing address can match rows with neither email nor phone. Contacts without identifying address/email/phone still require manual duplicate review.

The opt-in integration test imports all 169 rows, compares all mapped stored fields, and repeats the import with **zero new contacts and 169 skips**. The browser's earlier live failure was an old development-backend validator rejecting address fields; that backend is now synchronized. The user can reload the importer, select the original workbook, add `SOI`, review mappings, and retain Skip duplicates. This work did not retry the user's live import or automatically enroll/send to contacts.

## Capacity and dependency follow-ups

Contact duplicate matching currently reads all contacts in the organization per batch. Jennifer's batch is verified, but substantially larger future imports need normalized indexed matching with a safe backfill, plus server pagination for growing lists. Do not truncate duplicate reads silently. Development Convex insights reported no recent issues; that small dataset does not prove future scale.

Public OAuth token disclosure is fixed. Convex provides managed encryption at rest; application-level envelope encryption/key management would be additional hardening. Previously exposed provider credentials may still need revocation/rotation through their provider.

Version is 0.2.0. Updated compatible application dependencies and tooling, including Next 16.4.2, React 19.3.1, Convex 1.47, Clerk 7.9, Sentry 11.8, Stripe 23, Svix 2.8, Twilio 6.2, and Vitest 5. TypeScript 6 and ESLint 9 remain explicit ecosystem compatibility holds rather than claims of latest-major coverage. One pnpm lockfile, Node 24, and pnpm 10.28.1 are used. Webpack builds avoid the encountered Turbopack Google-font resolver failure.

The October production audit reported no known vulnerabilities. On November 30 the updated lockfile (Next.js 16.4.6 and follow-redirects 1.16.3) passed the high-severity production audit with three low and eight moderate findings. The full development dependency audit retains a high `braces` advisory through CLI tooling, with no available patched dependency resolution at review time: [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm). No advisory was suppressed.

## Validation

- **236 tests passed across 32 files**, with the private workbook test enabled: auth provider context, import/reimport, tenant roles/isolation, public form challenge/rate/consent checks, domain verification/provenance, checkout catalog/metadata, token omission, signed/tampered/rotated/retried webhooks, QR paths, and React subscription/storage behavior.
- ESLint and TypeScript pass without warnings. Backend tests run in a separate edge-runtime project; React tests run in jsdom. Convex guidance/installed skills were refreshed.
- Production dependency audit passes.
- Authenticated browser checks on the local frontend/development backend: dashboard, contacts/import, New Contact, transactions, tasks, templates/New Template editor, newsletters, QR codes, audiences, settings, billing and domain settings, showings, campaigns, social and flyers. No captured browser runtime errors at the end of these checks. No forms creating live test records or external communications were submitted.
- Production build uses the real locally configured Clerk/development Convex settings. This validates compilation/prerendering, not production service readiness.
- Development backend synchronized and public version/capabilities verified. Production release gate remains intentionally unsuccessful with absent service settings.

This is a source/dependency review with targeted tests and browser checks, not an external penetration test or a guarantee that every workflow is defect-free. See [deployment guide](deployment-guide.md) and [React audit](react-best-practices-audit.md).

Repeat the private workbook verification without copying private contacts into fixtures:

```sh
CONTACT_IMPORT_WORKBOOK='/absolute/path/to/contacts.xlsx' CONTACT_IMPORT_EXPECTED_ROWS=169 pnpm test
```

## Import preview follow-up

The ten-column preview was replaced with grouped contact/household, email/phone and address sections, expandable notes, and ten-contact pages covering the entire file. It reflows on phones and the dashboard navigation collapses so the sidebar does not squeeze the content. Field mapping uses readable labels. Moving between workflow steps or preview pages returns to the top.

Before the first import mutation, the browser checks that its actual Convex backend supports address imports. An older/unreachable backend leaves the reviewed file intact and prevents writes. Errors no longer dump raw Convex payloads into the product; interrupted imports distinguish confirmed saves and offer a Skip duplicates retry. A page-level regression verifies that an incompatible backend never invokes a mutation.

Verified the real workbook in the browser preview at desktop and 390px widths, both without document overflow, plus pagination and mobile navigation. No contacts were imported during this follow-up. The previously reported validator belongs to the older backend; the configured development deployment passes the compatibility query and its address import/reimport test passes.
