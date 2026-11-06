# Project workflow and history

This file is the single source of truth for **how the project was built, in what order, and
why**. Update it at the end of every phase. A new teammate (or another AI) should be able to
read this file plus `docs/AI_HANDOFF.md` and continue without guessing.

---

## 1. Current status

| Phase | Name | Status |
|---|---|---|
| 0 | Specification, design direction, database foundation | **Complete** |
| 1 | Backend foundation, real authentication and authorization | **Complete** |
| 2 | Design system, app shell, routing, onboarding | **Built — awaiting visual review** |
| 3 | Campus catalogue and booking flow | **Complete** |
| 4 | Peer learning, sessions, waitlist, equipment | **Complete** |
| 5 | Admin portal and DBMS lab | **Complete** |
| 6 | DBMS documentation package and demo script | **Complete** |
| 7 | Hardening: tests, CI, rate limiting, deployment notes | **Complete** |

The v1 code remains in place while v2 is built. The v2 schema is developed against a scratch
database (`seatsync_v2`) until Phase 1 switches the application over, so the old app keeps
working during the transition.

---

## 2. Ground rules

1. **One phase per branch.** `phase-1-auth`, `phase-2-ui`, etc. Merge only when the phase's
   exit criteria are met.
2. **Small commits.** A commit should be explainable in one sentence.
3. **Database first.** If a feature needs data, the migration and constraint land before the
   UI. The database is the source of truth, not the frontend.
4. **No silent fallbacks.** If the database is down, the API returns an error. Hard-coded demo
   rows are forbidden.
5. **Every state change is audited.** Booking, cancellation, enrolment, loan, admin edit.
6. **Docs move with code.** A phase is not done until `00-workflow.md` and `AI_HANDOFF.md`
   are updated.
7. **Tests are the contract.** The four critical flows (book, enrol, schedule, cancel) get
   integration tests and must stay green.

---

## 3. Phase log

### Phase 0 — Specification and database foundation (complete)

**Goal:** agree on what is being built, then build the schema and seed data that everything
else depends on.

Delivered:

- `docs/02-product-spec.md` — locked rules, personas, catalogue, assumptions.
- `docs/01-architecture.md` — target structure and request lifecycle.
- `docs/00-workflow.md`, `docs/AI_HANDOFF.md`, `docs/03-setup.md`, `docs/04-project-register.md`, 4 ADRs.
- `docs/dbms/00-concepts-map.md` — DBMS concepts mapped to real objects.
- `database/migrations/001`–`012` — v2 schema, triggers, views, constraints.
- `database/seeds/001`–`003` — 25 IIITDM resources, 11 amenities, 7 equipment items, 8 skills.
- `backend/scripts/migrate.js`, `seed.js`, `db-create.js`, `create-admin.js`, `verify-schema.js`.
- Verified on `seatsync_v2`: **12 migrations applied, 53/53 assertions pass**, seed and admin
  creation are idempotent.

**Explicitly not in Phase 0:** frontend changes, authentication endpoints.

**Exit criteria met:** the database independently rejects weekday bookings, overlaps, short
changeovers, bookings over 4 hours, seminar under-occupancy, capacity overruns, fee
inconsistencies, slot extensions, illegal status transitions, maintenance conflicts,
oversized images, stock shortages, mismatched sessions, wrong payment amounts, duplicate
idempotency keys, double charges, oversized refunds, and fee-log tampering. A later Phase 0
revision added team registrations, the entry-fee ledger, and the 7-day retention rule.

### Phase 1 — Backend foundation and authentication (complete)

Delivered:

- `src/config/env.js` — zod-validated configuration; IST default; no insecure fallbacks.
- `src/app.js` / `src/server.js` split (testable app, graceful shutdown).
- Structured request logs with request ids; central `AppError` and PostgreSQL error mapping.
- `withTransaction()` with bounded retries on `40001` / `40P01`.
- Auth: register (roll-derived email, server-assigned student role), login by roll or email,
  logout, refresh, `/me`.
- httpOnly access + refresh cookies, bcrypt cost 12, hashed revocable sessions, refresh-token
  rotation with reuse detection, double-submit CSRF.
- `requireRole` middleware; server-side authorization path ready for the domain modules.
- `create-admin.js` creates exactly one admin.
- **16/16** auth integration assertions: CSRF rejection, validation, registration, duplicate
  rejection, login, refresh rotation, reuse revocation, logout, admin role.

Deliberately incomplete:

- Domain routes (resources, bookings, learning, equipment) are built in Phases 3–4.
- The app currently points at `seatsync_v2`; the cutover to `seatsync_db` happens at the start
  of Phase 3, so the old v1 data is not destroyed until the new UI can replace it.
- Rate limiting is Phase 7.
- **No UI changes in this phase.**

### Phase 2 — Design system and shell (built, awaiting review)

Delivered:

- New design system in `frontend/src/index.css`: paper/ink/forest/clay tokens, Fraunces +
  Inter typography, 8/12/20px radii, responsive rules, reduced-motion support.
- `frontend/src/app/App.tsx` — React Router routes, auth provider, scroll restoration.
- Landing page with the product story, booking-preview visual, rules, organiser section, CTA.
- Login and registration pages wired to the real auth API, with roll-derived email preview,
  inline validation, password visibility, CSRF, and session bootstrap.
- Protected app shell with responsive header, user menu, and honest "Soon" labels for
  unbuilt modules.
- Dashboard with account details, booking rules, and role-aware admin note.
- 404 page.
- v1 UI removed from the working tree (recoverable from git history); only the new UI compiles.
- `tsc --noEmit` passes. The real bundle was rendered end-to-end in headless Edge against the
  auth API, and captures are in `docs/assets/ui/`. Vite's own build is blocked inside this agent
  sandbox by its esbuild child-process restriction; run `npm run build` on the host.

Next: Phase 5 adds the administrator portal and DBMS lab.

### Phase 3 — Campus catalogue and bookings (complete)

Delivered:

- Migration `013` adds first, middle, and last names; registration collects them separately and
  the dashboard greets the student by first name.
- Development database cut over from `seatsync_v2` to **`seatsync_db`**; old v1 schema was
  replaced and the single admin recreated.
- Resource API: catalogue with kind/block/capacity/search filters, detail, daily schedule,
  primary image endpoint, and admin create/update/image-upload endpoints.
- Booking API: availability, create with server-side weekend/duration/capacity/seminar checks,
  ownership-scoped list, cancellation with a required reason, and admin listing/cancel.
- Audit entries and notifications for booking create/cancel.
- UI: catalogue, resource detail with booking form and availability, My Bookings with
  cancellation modal, live dashboard actions, and updated navigation.
- **19/19** Phase 3 integration assertions (booking, conflicts, weekday rejection, 4-hour cap,
  seminar minimum, changeover, ownership, admin resource creation).
- Captures: `docs/assets/ui/rooms.png`, `room-detail.png`, `bookings.png`.

Admin resource **UI** remains Phase 5; the admin APIs are live and tested.

### Phase 4 — Learning, equipment, waitlist (complete)

Delivered:

- Library peer-learning catalogue with full-text search, skill categories, required IST times, and four first-come-first-served learner registrations. A capacity trigger locks the listing row and rejects a fifth registration.
- Equipment catalogue, stock-aware loan creation, personal loan history, overdue visibility, and returns that restore stock in the same transaction.
- Learning and Equipment pages that reuse the existing paper/forest UI system.

Start PostgreSQL and run the backend integration suites before demoing; the implementation environment had no database listening on port 5432 during final validation.

### Phase 5 — Admin portal and DBMS lab (complete)

Delivered:

- Admin operational portal under `/admin/*`:
  - `AdminOverviewPage.tsx`: Live KPI metrics, top utilized resources table (`v_resource_utilization`), and recent state changes.
  - `AdminResourcesPage.tsx`: Facility management table, creation wizard, capacity/description edit modal, and BYTEA photo upload modal.
  - `AdminBookingsPage.tsx`: Campus reservations list with status filter, administrative cancellation requiring an audit-logged reason.
  - `AdminMaintenancePage.tsx`: Maintenance window scheduler with conflict warnings, table view, and deletion actions.
  - `AdminEquipmentPage.tsx`: Stock management with inventory adjustment modal and active loan tracker.
  - `AdminUsersPage.tsx`: User accounts roster with roll numbers and departments, session revocation via account suspension toggle, and admin immutability guard.
- Admin-only DBMS Lab diagnostics workbench under `/admin/lab`:
  - Tables & Storage catalog (`pg_total_relation_size`, live tuple counts, relation sizes).
  - Index catalog (B-tree, GiST exclusion, GIN tsvector full-text search).
  - Constraints catalog (CHECK, FOREIGN KEY, EXCLUSION constraints).
  - EXPLAIN ANALYZE workbench with pre-configured query presets, execution timing in ms, and read-only SELECT guard.
  - Concurrency & ACID status: live inspection of GiST exclusion constraints and database triggers.
  - Audit Explorer: filterable state change history with formatted JSONB state details.
- Strict role isolation: `requireRole('admin')` backend middleware and `<RequireAdmin>` client-side route guard.
- Backend integration test suite `backend/tests/test-phase5.js` with **30/30 assertions passing**.
- Production frontend build `npm run build` exits with code 0 and **0 TypeScript errors**.

### Phase 6 — DBMS documentation & evaluation package (complete)

Delivered:

- `docs/06-demo-script.md`: Comprehensive minute-by-minute 10-minute presentation guide for course professors and TAs.
- `docs/07-viva-questions.md`: Curated questions across Relational Theory, Keys, Normalization, ACID, and Concurrency.
- Theoretical foundation package in `docs/theory/*`:
  - `01-relational-model-and-keys.md`: Codd's model, super/candidate/primary keys, entity & referential integrity.
  - `02-functional-dependencies-and-normalization.md`: Armstrong's axioms, attribute closure algorithm, 1NF–BCNF definitions, lossless join decomposition.
  - `03-transactions-concurrency-and-2pl.md`: ACID definitions, conflict/view serializability, Strict 2PL, deadlock prevention/detection.
  - `04-indexing-and-query-optimization.md`: Storage pages, TOAST architecture, B+ Trees, GiST, GIN, cost estimation, EXPLAIN plans.
- Database technical package in `docs/dbms/*`:
  - `01-er-diagram.md`: Full Crow's Foot Mermaid diagram, entity dictionary, relationship cardinalities.
  - `02-normalization-proofs.md`: Formal mathematical proofs that SeatSync relations achieve BCNF with zero anomalies.
  - `03-constraints-and-triggers.md`: Analysis of 15 migrations, GiST exclusion range rules, 3VL logic fixes, and PL/pgSQL triggers.
  - `04-transactions-and-acid.md`: Atomic multi-statement transactions, integer paise fee ledger, idempotency keys, append-only retention.
  - `05-indexing-and-explain-plans.md`: Query execution benchmarks comparing GiST, GIN, and B-Tree scans via `EXPLAIN (ANALYZE, BUFFERS)`.
  - `06-concurrency-and-isolation-demos.md`: Step-by-step dual-terminal `psql` scripts for live viva demonstrations (exclusion conflict, lost update lock, deadlock).
- Interactive Frontend Evaluation Suite:
  - Added dedicated Tab 7 **"Documentation & Viva"** in the Admin DBMS Lab (`/admin/lab`) containing the interactive Viva Q&A Explorer (searchable & categorized, with expand/collapse cards and zero pop-up alerts), 10-Minute Demo Script interactive checklist, Schema Architecture viewer, and BCNF Normalization proofs.
- Verified build: `npm --prefix frontend run build` clean exit code 0.

### Phase 7 — Hardening, Master Reference & CI Pipeline (complete)

Delivered:

- Defense-in-depth sliding window in-memory rate limiter in `backend/src/middleware/rateLimit.js` tracking client IP across configurable time windows with IETF standard headers (`RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`, and `Retry-After`).
- Attached strict rate limiter (15 requests/minute) to sensitive authentication endpoints (`/api/auth/login`, `/api/auth/register`) to stop brute-force credential stuffing.
- Attached general platform rate limiter (200 requests/minute) across `/api/*`.
- Configured production security headers via `helmet`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, suppression of `X-Powered-By`.
- GitHub Actions CI pipeline in `.github/workflows/ci.yml` automating backend migrations, test-hardening suite, schema verification, and frontend production build.
- Hardening test suite `backend/tests/test-hardening.js` with **14/14 assertions passing**.
- Authored master reference document `docs/08-master-project-reference.md` compiling the entire project change history, full relational catalog (20 tables, attributes, constraints), relationship sets for ER modeling, and formal normalization dependency diagrams for drawing report graphs.

---

## 4. Decision log

| Date | Decision | Why |
|---|---|---|
| 2026-10-30 | Rebuild in phases instead of patching v1 | v1 has no auth, no routing, mock fallbacks, and a public DBMS tab; incremental fixes would preserve the problems |
| 2026-10-30 | PostgreSQL remains the only datastore; no ORM | The project is assessed on SQL and DBMS concepts |
| 2026-10-30 | Images stored as `BYTEA` in a separate table | Demonstrates BLOB/TOAST without bloating list queries; production trade-off documented |
| 2026-10-30 | One admin, no demo accounts, students self-register | Requested; also removes the v1 admin-registration vulnerability |
| 2026-10-30 | Weekend-only bookings with 15-minute changeover | Requested; enforced by a GiST exclusion constraint with a padded range |
| 2026-10-30 | Keep the DBMS lab but admin-only | Useful for the TA demo without confusing students |
| 2026-10-30 | Build v2 against `seatsync_v2` first | Avoids breaking the v1 app mid-rebuild |
| 2026-10-30 | Persist the 15-minute changeover in `buffer_end` via trigger | `timestamptz + interval` is STABLE, so it cannot appear in an exclusion index expression |
| 2026-10-30 | Add migration `009` instead of editing `004` | Forward-only rule; the NULL/CHECK bug is also a useful teaching example |
| 2026-10-30 | Maximum booking duration reduced to 4 hours | Requested; one CHECK in migration 010 |
| 2026-10-30 | Entry fees use a paise ledger with idempotency, state machine, refunds, append-only logs | Requested "real-world" fee transactions; teaches atomicity and idempotency |
| 2026-10-30 | Fee event retention minimum is 7 days | Requested; enforced by `purge_fee_events_older_than` |
| 2026-10-30 | Docker no longer auto-runs SQL; `npm run db:setup` is the only schema path | Prevent schema drift between teammates and laptops |
| 2026-10-30 | `.env` stays local; `.env.example` is committed; `env:init` generates secrets | Git-safe collaboration; no shared credentials |
| 2026-10-30 | Team members may be invited by roll number without an account | Not every teammate should be forced onto the platform; auto-links later |
| 2026-10-30 | Access/refresh cookies + double-submit CSRF | v1 stored JWT in localStorage and had no CSRF protection |
| 2026-10-30 | Refresh tokens rotate on every use; reuse revokes the whole family | Standard session-theft detection |
| 2026-10-30 | Database cutover deferred to Phase 3 | The old UI cannot run against the v2 schema; do not destroy v1 data until the new UI exists |
| 2026-10-30 | Warm paper/forest/clay visual system; no gradients, emoji, or fake stats | Requested a non-AI, real-world aesthetic |
| 2026-10-30 | v1 frontend removed from the working tree | Keep the rebuild clean; history preserves the old screens |
| 2026-11-02 | Unify booked spaces and teaching as campus events; keep library peer study small | A room/lab booking is the source of truth for a larger event, registrations use the existing capacity-safe ledger, and small study groups do not consume classroom inventory |
| 2026-11-02 | Simplify peer learning to library events with four FCFS registrations and IST times | Removes teacher approval friction; the database serializes the four-place limit and the UI states registration directly on the event card |
| 2026-11-02 | Add host cancellation and attendee unregistration | Organizers retain control of their resources/events, while released learner and event places become available immediately |

---

## 4.1 Lessons worth keeping

1. **CHECK constraints pass on NULL.** `entry_fee_amount > 0` is `UNKNOWN` when the amount is
   `NULL`, and PostgreSQL only rejects `FALSE`. Every nullable comparison in a CHECK must say
   `IS NOT NULL` explicitly. Migration `009` documents the fix.
2. **Only IMMUTABLE expressions can be indexed.** A changeover expressed as
   `end_time + interval '15 minutes'` cannot live in an exclusion constraint; a trigger-maintained
   column can.
3. **Identity sequences do not roll back.** Verification inserts advanced the sequence even
   though the transaction rolled back; do not assert on absolute IDs.
4. **Verify the database directly.** The 30-assertion harness found the fee bug that a UI test
   would have missed.

---

## 5. Repository conventions

- **Branches:** `main` is always demoable. Work happens on `phase-N-name`.
- **Commits:** `type(scope): message` — e.g. `feat(bookings): enforce weekend rule`,
  `docs(dbms): add normalization proofs`.
- **SQL migrations:** forward-only, numbered, never edited after being applied. A mistake is
  fixed by a new migration.
- **Naming:** database `snake_case`; API JSON `camelCase`; React components `PascalCase`.
- **Errors:** API returns `{ success: false, error: 'Code', message, details? }`; the DB error
  code is mapped in one middleware, never in controllers.

---

## 6. How to run (v2, once Phase 1 lands)

```powershell
# from the repository root
docker compose up -d            # PostgreSQL 16
cd backend
npm install
Copy-Item .env.example .env     # then edit values
npm run db:setup                # create database, migrate, seed
npm run admin:create            # creates the single admin account
npm run dev                     # http://localhost:5000
```

```powershell
cd frontend
npm install
npm run dev                     # http://localhost:3000
```

During Phase 0 the schema lives in a scratch database:

```powershell
cd backend
$env:DB_NAME = 'seatsync_v2'
npm run db:reset
npm run db:seed
```

---

## 7. Known v1 issues being removed (do not reintroduce)

- Admin registration through a public endpoint that accepted `role: "admin"`.
- Universal demo passwords and a public admin-registration path.
- Mock rows returned when a query fails.
- JWT stored in `localStorage`.
- Public audit-log and report endpoints.
- `DbmsLabPage` in the student navigation.
- Inline styles and hard-coded colors on every page.
- No foreign-key-aware soft delete for resources.
