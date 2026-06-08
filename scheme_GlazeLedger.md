# Scheme: GlazeLedger

## Executive Summary

GlazeLedger is a focused web app for ceramic artists, pottery teachers, and small studios to preserve glaze experiments and kiln firing outcomes. The MVP turns glaze recipes, test tiles, kiln schedules, clay bodies, and defect notes into structured records with printable labels and optional public result cards. It is intentionally not a broad studio-management suite, ecommerce tool, safety-certification product, or AI glaze advisor.

## Problem

Potters commonly track glaze tests in paper notebooks, masking-tape labels, spreadsheets, and memory. Valuable failed tests are discarded or become impossible to interpret later because the clay body, cone, firing atmosphere, application thickness, or defect notes are missing. Small studios also struggle to teach repeatable glaze processes because students cannot easily connect a test tile to the exact recipe and firing conditions.

The practical pain is repeated wasted materials, hard-to-reproduce beautiful surfaces, preventable glaze defects, and lost studio knowledge when a teacher, technician, or artist leaves.

## Users

Primary users:
- Hobby ceramic artists running repeated glaze tests.
- Small pottery studios with shared kilns.
- Ceramic teachers who need students to document test tiles.
- Community kiln operators who want cleaner firing records.

Secondary users:
- Ceramic technicians maintaining studio glaze libraries.
- Small-batch ceramic sellers who want process records for repeatable production.

## MVP Features Only

1. Username/password registration and login.
2. Dashboard with recent glaze recipes, firing runs, and result cards.
3. Glaze recipe CRUD with material lines, units, notes, and owner-only visibility.
4. Firing run CRUD with cone, atmosphere, kiln name, schedule notes, and firing date.
5. Test result records linking one recipe to one firing run with clay body, application thickness, rating, defect tags, and result notes.
6. Printable test-tile labels as HTML/CSS print sheets.
7. Optional public result card with a share URL and no private material-cost information.
8. Credit ledger for export/label actions.
9. Simple purchase placeholder page explaining Stripe/PayPal integration points without collecting live payment in MVP.
10. Account settings and logout.
11. D1 migration schema.
12. Root project overview file after build.

## Non-MVP Features

- Photo uploads and R2 storage.
- AI glaze suggestions.
- Supplier catalog integrations.
- Studio class rosters.
- Team permissions beyond simple ownership.
- Kiln controller imports.
- Native mobile app.
- Marketplace for selling recipes.
- Formal ceramic safety certification.

## System Design

GlazeLedger is a single Cloudflare Worker app using server-rendered HTML and form POSTs. The native TypeScript module Worker handles routing directly so the MVP does not depend on an unsupported scaffolded framework. D1 stores users, sessions, recipes, firings, results, public cards, credit events, and audit events. The Worker uses opaque random session tokens stored only as hashes in D1, secure cookies, and Web Crypto PBKDF2 password hashing with per-user salts.

All user input is validated server-side before D1 writes. SQL access uses prepared statements with bound parameters. Public card routes only expose fields intentionally marked public. Structured logs are emitted as JSON with level, event name, and request context.

## Monetization

Allowed payment gateways: Stripe and PayPal for MVP planning. BTCPayServer can be added later for crypto, but not in the first build.

Month 1:
- Free account includes 20 private records and 5 export credits.
- $7 one-time credit pack for 25 label/export credits through Stripe or PayPal.

Year 1.5:
- $9/month solo plan with unlimited private records and 100 monthly export credits.

Year 3.5:
- $29/month studio plan with shared kiln logs, class templates, and studio library exports.

Year 8:
- Supplier catalog partnerships, material database licensing, and paid studio networks.

## Assumptions

- Ceramic artists will pay for repeatability, not generic note-taking.
- Visual public result cards create organic growth in craft communities.
- Cloudflare Worker + D1 is sufficient for the first thousands of users.
- No photo upload in MVP keeps storage, moderation, and cost low.
- Users understand the app is a recordkeeping tool, not a safety guarantee.

## Risks

- Potters may prefer paper if data entry is too slow.
- Public cards could accidentally expose recipes users meant to keep private.
- Glaze materials can involve safety considerations; the app must avoid giving chemical or food-safety claims.
- Niche market may be smaller than expected.
- Label printing must be usable or the viral loop weakens.

## Region and Demographic

Initial market: English-speaking ceramic hobbyists, small studios, and instructors in the United States, Canada, United Kingdom, Australia, and New Zealand. The product is operated remotely through a New Mexico LLC and sells digital software access globally where payment processing is supported.

## Required Framework Specification for Step 7

Hosting approach:
- Cloudflare Worker.
- Justification: a Worker can serve the entire server-rendered web app, API routes, static styles, and D1 queries with near-zero ops and no separate backend host.
- Not used: Fly.io, Render, Railway, Vercel, Netlify, Azure, PostgreSQL, or non-D1 databases.

Frontend approach:
- Server-rendered HTML through a native TypeScript Cloudflare Worker; no separate frontend framework needed.
- Frontend init command: none.
- Justification: the MVP is form-heavy CRUD with print pages, so server-rendered HTML avoids SPA complexity and deploys cleanly on Workers.

Backend framework:
- Native Cloudflare Workers TypeScript module worker.
- Exact init CLI command for Step 7: `npm create cloudflare@latest -- glazeledger-worker --type=hello-world --no-deploy --no-open --no-git --lang=ts`
- Justification: the current C3 installed by `npm create cloudflare@latest` rejected `--framework=hono`, while the official hello-world Worker template is supported and is sufficient for a small server-rendered CRUD app.

Database:
- Cloudflare D1.
- Justification: GlazeLedger needs relational records, joins, ownership checks, credit events, and migration-ready SQL; D1 is the required default and fits the access pattern.

Authentication:
- Username + password only.
- Justification: matches the required override and avoids OAuth, magic links, social login, and third-party identity dependencies.

AI Model Provider:
- None.
- Justification: the MVP does not need generative responses; deterministic templates and validation are sufficient.

Payment gateway:
- Stripe and PayPal.
- Justification: both are allowed, familiar for digital products, and fit one-time credit packs and subscriptions; live payment is represented by integration placeholders in the MVP.

Configuration:
- All environment-specific values must be read from Wrangler vars or `.dev.vars` / `.dev.vars.template`.
- Required config names: `APP_ENV`, `DEFAULT_FREE_CREDITS`, `STRIPE_CHECKOUT_URL`, `PAYPAL_CHECKOUT_URL`.

## Build Scope

Build a deployable Cloudflare Worker app in `~/mvp/GlazeLedger/` using only the init command above. Implement server-rendered pages, D1 schema, validation, secure password hashing, cookie sessions, JSON structured logging, credit ledger, printable labels, public cards, and an overview file in the project root. Do not run `npm run test`, do not run `npm run dev`, and do not perform live `curl` tests.
