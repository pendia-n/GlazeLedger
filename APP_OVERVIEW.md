# GlazeLedger Overview

GlazeLedger is a Cloudflare Worker + D1 web app for ceramic artists and small pottery studios. It records glaze recipes, kiln firings, and test-tile results, then produces private dashboards, opt-in public result cards, CSV export, and printable label sheets.

## Built MVP

- Username + password authentication only.
- Opaque random session tokens stored as hashes in D1.
- D1 schema for users, sessions, recipes, firings, results, credit events, and audit events.
- Private recipe, firing, and result CRUD.
- Opt-in public result cards at `/p/:slug`.
- Label exports that consume credits.
- Billing placeholder using configured Stripe/PayPal checkout URLs.
- CSV export for user-owned result data.
- Structured JSON logging and CSRF checks on mutating authenticated forms.

## Stack

- Cloudflare Worker, native TypeScript module format.
- Cloudflare D1 as the only database.
- Server-rendered HTML and CSS; no separate frontend framework.
- Wrangler deploy target: `glazeledger-worker`.

## Important Boundaries

GlazeLedger is recordkeeping software. It does not certify glaze safety, durability, toxicity, food-contact suitability, kiln safety, or regulatory compliance. Public sharing is opt-in and recipe material lines remain private by default.

## Project Paths

- Worker app: `glazeledger-worker/`
- D1 schema: `glazeledger-worker/schema.sql`
- Wrangler config: `glazeledger-worker/wrangler.jsonc`
- Environment template: `glazeledger-worker/.dev.vars.template`
