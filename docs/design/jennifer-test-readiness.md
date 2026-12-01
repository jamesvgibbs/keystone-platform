# Jennifer test readiness — 2026-10-17

Decision: expose a focused contact workspace for Jennifer's validation. Passing unit tests or rendering a polished page alone does not make a feature ready for her. “Available” below means implemented and covered for the stated small-list test scope; Jennifer's acceptance remains an explicit next step. No production launch or external-provider acceptance is claimed.

## One development switch

```dotenv
NEXT_PUBLIC_ENABLE_DEVELOPMENT_FEATURES=false
```

This is set to `false` in local `.env.local` and documented in `.env.local.example`. Unset, `false`, and every value other than literal lowercase `true` keep the focused scope. Set `true` to reveal all development features. Restart Next dev after changes; rebuild/redeploy production and preview bundles because `NEXT_PUBLIC_*` values are captured at build time. This switch is public and contains no secret.

The central policy is `src/lib/feature-readiness.ts`. Desktop/mobile navigation share that policy. `src/proxy.ts` also rejects withheld direct URLs with 404, including nested routes and tenant portal hosts. Auth and platform-admin checks still apply when enabled. Unknown future dashboard routes default to withheld until reviewed.

The flag controls UI and page exposure. It does not configure providers, bypass tenant roles, grant platform-admin access, alter subscription entitlements, enable backend demo tools, or stop existing backend workers/webhooks. Existing database feature flags remain separate. This is not a backend authorization or communications kill switch.

## Available for Jennifer

| Feature | Decision and evidence | Test boundary |
| --- | --- | --- |
| Sign-in, organization context | Retain existing Clerk/Convex provider boundaries, tenant bootstrap and organization switcher. Auth/provider/tenant isolation regressions pass. | Jennifer must confirm her actual account and intended organization after sign-in; no live new account was created in this review. |
| Initial setup | Profile-only setup in focused mode; preserve organization bootstrap and profile saves. Regression proves it does not force plan/MLS/provider steps or permit “Complete Later” before a workspace exists. | Requires working Clerk configuration; does not activate paid services. |
| Overview | Replace service-dependent metrics, demo lead scores, showings and activation prompts with direct Contacts, Import and Tasks workflows. | No inference of pipeline, engagement, or real-time alert readiness. |
| Contacts | Name search, source filter, name/date-added/last-contact sorting, reverse order, pagination, stable selection, mobile list/detail, new-contact shortcut. | Current importer/list matching is verified for the supplied 169-record workbook, not thousands of contacts. Behavioral-score sorting is withheld. |
| Household details | Primary/household member, emails/phones, both structured addresses, source, imported notes, added/last-contact dates. | Existing two-person record model; additional imported family details remain labeled notes. No invented communication consent. |
| Add/edit/delete contacts | Tenant-scoped writes and read-only presentation. Soft deletion retains confirmation. Fixed optional-field clearing: an explicit allowlist removes emptied fields while preserving omitted values; empty tags save as `[]`. UI and backend regressions cover clearing, conflicting instructions and cross-tenant refusal. | The optional `clearFields` API extension must be deployed before this frontend. The release compatibility check now requires `explicitFieldClearing` so it rejects an older backend. It is backward-compatible; existing clients that omit it retain partial-update semantics. |
| Contact import | CSV/XLSX, mapping, grouped preview, household fields, both addresses, extra details in notes, explicit SOI batch tag, skip/merge/overwrite handling, batch progress and interrupted-import recovery. | Real-workbook test verifies 169 records and duplicate-safe reimport. Backend compatibility check remains before writes. No live import was submitted during this review. |
| Notes | Contact-linked add/read with pending/error state and focus management. | No unsupported note-edit/delete actions are offered. |
| Tags | Contact add/remove; Settings tag rename/consolidation/removal with confirmation, role gating, pending state and recoverable errors. | Changes affect the current organization; validate consolidation with disposable test records first. |
| Follow-up tasks | Contact-linked creation/completion and Tasks list creation, filtering, editing, priority, date, status and deletion confirmation. Role gating and update-error handling added. Date-only values use local dates; explicitly clearing dates/descriptions now works. | Transaction linking is withheld. Contacts can be linked, changed or cleared when editing a task. No email/SMS reminder delivery is implied. |
| Contact search | Search remains in the contact index beside the source and sort controls. The redundant organization/global-search/New-contact toolbar has been removed at the user's request. | The global command search is no longer mounted; listing subscriptions and misleading listing-to-transaction results remain withheld. |

## Withheld behind the switch

These are not all empty implementations. Some have useful CRUD and test coverage, but lack complete integration or acceptance evidence for the whole workflow Jennifer would see.

| Feature | Why withheld | Required before promotion |
| --- | --- | --- |
| Email/phone verification | ZeroBounce and Numverify integration paths exist. Unconfigured/error paths cannot establish validity; “Unknown” is not a successful verification. The current rows provide little actionable guidance. | Real-provider responses, timeouts/errors, invalid/catch-all/unknown handling, stale-result behavior after editing, meaningful cost/retry feedback, and clear ownership/consent distinctions. |
| Email/SMS compose and marketing subscription actions | Credentialed sending, sending domain, delivery failures, usage and consent behavior have not been accepted end to end. | Verify provider configuration, tenant sender identity, unsubscribe enforcement, receipts/failures and safe retry on the intended deployment. |
| Communication timeline | Real stored history exists, but the larger communications workflow is withheld. | Validate historical versus new communications and channel filters with the accepted sending flows. Notes remain available separately. |
| Behavioral activity and score | Relies on portal/email/QR event collection; existing sample/stale activity can imply readiness that has not been established. | Real event capture and scoring evidence, meaningful empty/stale states, no demo-data ambiguity. |
| Transactions and documents | CRUD, checklist, status and tenant tests exist. The document screen links external URLs rather than providing the full file-upload/signing experience its context can suggest. | Full create/edit/close/checklist/deadline/document test with real workflow expectations; label external links accurately and validate file/signing behavior. |
| Showings | Request/status storage works; notification code still contains TODOs and relies on listings. | Real listing context, confirmation/cancellation notifications, timezone and client/agent acceptance. |
| Templates | Editor/CRUD exist, but the full template-to-send workflow is not accepted. | Render variables, previews, sanitization and actual delivery before treating this as a ready marketing feature. |
| Campaigns/drips | State/tenant tests exist; scheduled outreach depends on accepted providers, recipients and consent. | Scheduled execution, recipient selection, pause/unsubscribe, retry/idempotency and real delivery acceptance. |
| Newsletters | Draft CRUD exists; scheduling/sending is a larger provider-dependent workflow. | Preview, recipients, schedule, delivery, partial failure, metrics and duplicate-send prevention. |
| QR codes/open houses | Generation and backend registration tests exist; destination/registration/notification experience depends on tenant hosting and public forms. | Scan a real printed code through the intended branded domain, registration challenge/consent, correct CRM record and promised notification. |
| Social publishing | Publishing retains placeholder/demo behavior; cannot be represented as real publishing. | Real OAuth/token lifecycle, platform API publication, media, schedule and error handling. |
| Audiences/ad exports | Segmentation and CSV export implementation exist; ad-platform acceptance is unverified. | Correct row selection, consent/suppression policy, escaping and destination-accepted schema. |
| Property flyers | Preview/print surface has not been validated as a complete, accurate listing-to-export workflow. | Real listing assets/data, correct content, print/PDF output, desktop/mobile controls. |
| Website/portal/blog/property search/favorites/client account | Content storage and portal routes exist, but MLS feed, map, tenant host and public-form acceptance are incomplete. | Real tenant/domain resolution, actual MLS feed/search/listing/favorite/account workflows and form acceptance. |
| Domain and email-domain settings | Server integrations exist, but require provider credentials and real DNS/SSL/email confirmation. | Provider-confirmed setup, failure recovery, stale-response rejection and acceptance on the intended domains. |
| Integrations/email sync | MLS connection UI is incomplete; email sync contains placeholder/demo behavior. | Real connection, token refresh/revocation, fetch/sync, failure and disconnection evidence. |
| Team settings | Invitation, acceptance, member role change/removal and organization switching need real Clerk acceptance. | Multi-user invitation/acceptance/role/revocation test with tenant isolation. |
| Billing/pricing/trial claims | Server catalog/webhook tests exist, but intended Stripe checkout/customer portal and service configuration have not been accepted. | Owner checkout, selected plan/seats, payment outcomes, subscription lifecycle and signed webhook acceptance. |
| Notifications and QR browser prompt | Browser permission/service-worker setup alone does not establish delivered scan notifications. | Real subscription/push delivery and correct alert context, permission denial and recovery. |
| Admin/debug/demo tools | Platform operations and sample/reset tools do not belong in Jennifer's validation. | Separate platform-admin operations review; backend demo restrictions stay independent. |
| Full marketing pages | Broad provider/trial claims exceed the focused test scope. | Restore after advertised workflows are accepted. The default public landing describes the actual contact workspace. Legal/auth routes remain available. |

## Visual corrections

- Contact filters use native select menus with custom chevrons inset 12px, instead of browser arrows cramped against the border. Text has reserved space; the contact index is 300px on desktop so default filter values remain readable. Shared custom select triggers also use consistent insets.
- Verification, communication buttons, unsupported tabs, score metadata, notification prompts and demo settings disappear entirely in focused mode; they are not left as failing buttons.
- Meridian colors, typography, hierarchy and responsive navigation are preserved.

## Jennifer's acceptance checklist

Use her intended organization. Start with disposable records for create/edit/delete tests.

1. Sign in, confirm organization, open Contacts, search by name, change source/sort and paginate on desktop and phone.
2. Add a contact with a household member and both addresses. Edit it, clear an optional field, save, reload and verify the cleared value stays cleared. Verify other fields remain intact.
3. Add a note and a tag. Rename/consolidate a disposable tag and verify counts and contact details.
4. Create a contact-linked follow-up with a due date, edit/clear the date, mark it complete, and confirm it disappears from pending follow-ups. Delete only disposable tasks after confirmation.
5. Select the supplied workbook and review all field mappings, both addresses, household fields and extra notes. Expect 169 rows. Add `SOI` explicitly; this is classification, not permission to send.
6. Review duplicate policy and summary before committing real imports. Existing imports may correctly produce skips rather than 169 new records. Retry with Skip duplicates only after reviewing any partial-import summary. Validate a repeated import creates no additional records.
7. Confirm unavailable features are absent from navigation, shortcuts and contact actions. Bookmarked withheld routes should return 404 with the switch off.

This review did not send messages, make payments, import private records into the live database, or create/delete live test records. Backend clearing regressions run in isolated Convex tests. Production remains a separate release gate.

## Completed verification

- Lint, TypeScript and all 289 tests across 37 files passed, including the supplied 169-record workbook, feature policy, onboarding, field clearing and tenant refusal regressions.
- Production frontend builds passed with the development switch both `true` and `false`.
- Desktop and 390px phone checks confirmed the reduced navigation, readable filter values, inset arrows and hidden contact controls. A withheld direct route returned 404.
- Development backend `dev:dutiful-zebra-904` was synced, and the read-only compatibility check confirmed the required `explicitFieldClearing` capability. Production was not deployed.
- The independent [finish review](jennifer-readiness-review.md) returned `ship` for this bounded Jennifer validation surface. Actual account acceptance and the live import remain Jennifer's checklist above.
