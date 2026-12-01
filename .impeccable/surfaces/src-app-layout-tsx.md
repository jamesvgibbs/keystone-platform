---
version: 1
slug: "src-app-layout-tsx"
primary_target: "src/app/layout.tsx"
related_targets: ["src/app/(dashboard)/layout.tsx","src/app/(dashboard)/dashboard/contacts/page.tsx","src/app/(dashboard)/dashboard/contacts/[id]/page.tsx","src/app/(dashboard)/dashboard/contacts/import/page.tsx"]
---

# Meridian application redesign

Scope: all application routes and shared controls. Dashboard/admin/portal are Operate surfaces; marketing and legal pages retain their jobs while adopting the same identity. The user selected Meridian and authorized a sweeping implementation across all pages and controls; no further concept selection is pending.

Latest exposure policy (2026-10-17): the user requested a focused Jennifer validation workspace. Default navigation is Overview, Contacts, Tasks and Settings; unaccepted workflows and their direct routes are withheld behind `NEXT_PUBLIC_ENABLE_DEVELOPMENT_FEATURES=true`. This supersedes the broad navigation promise below for the default mode, while retaining the full Meridian implementation for development. See `docs/design/jennifer-test-readiness.md` for the feature decisions and acceptance boundaries.

Latest layout refinement: remove the entire secondary toolbar (organization switcher, global search and duplicate New contact action) in both modes. Contact search and Add/Import remain in the contact workspace. Give the index its own compact boundary and separate the household record with whitespace rather than a large enclosing card. At desktop widths from 1280px, follow-up/notes/tags occupy a quiet 240px supporting column with a fine divider; below that they follow household content. Preserve all underlying data, roles, imports and editing behavior. Initials use the existing sage and modest corner language; no new design tokens or decorative assets.

## Direction contract

THESIS: Relationship-first work with clear next actions; replace ornamental cream/gold surfaces and giant metric headings with readable hierarchy and accessible controls.

OWN-WORLD: White workspace, forest #173e38 actions, sage #edf2ec selection, ink #203a34, fine #dfe5df dividers, practical sans typography, modest corners and restrained elevation.

STORY: An agent finds a person, understands their household and history, then edits, adds a note, or follows up. Navigation keeps every existing destination reachable through direct core tabs and grouped menus. Imports preserve both addresses and explicit duplicate handling.

FIRST VIEWPORT: Horizontal brand/navigation header; workspace context and primary actions below; contacts index alongside household detail at desktop, focusable list-to-detail navigation on phones. Other pages inherit the shell, typography, control language and spacing without losing their workflow.

FORM: Meridian, grounded candidate 1 selected by the user; code-led, using the selected Meridian design recorded in DESIGN.md. seed:de18c8a8a5c103a7. Signature: persistent household context as activity changes. Motion: short state transitions with reduced-motion fallback.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Required behavior

Preserve auth/provider boundaries, tenant roles, routes, existing actions, data models, imports, contact notes, two addresses, unsubscribe handling and demo safeguards. No mock records in the working app. No new provider integrations or production deployment implied. Scope includes shared primitives and all marketing, dashboard/settings, admin, auth and portal routes. Agent-configurable portal branding remains honored. Existing unfinished controls must be wired to an existing appropriate flow or made honestly unavailable.

## Verification

Representative authenticated desktop/mobile screens, route/primitive coverage, navigation destinations, import compatibility/duplicate regressions, lint/types/tests/build. Inspect in one batched round, fix material issues together, then confirm once. Independent finish review and extracted design documentation follow.
