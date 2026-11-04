# Project register — requirements, decisions, progress

> Single place for **what we must build (FR), how it must look and behave (DR/NFR), what we
> decided, what is done, and what remains**. Update this file at the end of every phase.
>
> Status values: `Done` · `Partial` · `Planned` · `Deferred`
> "Done" for a database rule means it is enforced and covered by `npm run db:verify`; the API
> and UI may still be pending, which is noted in the phase column.

Last updated: **2026-11-02, end of Phase 4 implementation**.

---

## 1. Functional requirements

### 1.1 Identity and access

| ID | Requirement | Enforced by / where | Phase | Status |
|---|---|---|---|---|
| FR-01 | A public intro page explains SeatSync before login and makes clear that an admin account exists | Frontend `/` | 2 | Done |
| FR-02 | Students self-register using their IIITDM roll number; email is always `<roll>@iiitk.ac.in` | `users_student_identity` CHECK + auth API + `/register` | 0 (DB), 1 (API), 2 (UI) | Done |
| FR-03 | Exactly one administrator; no public route can create or promote an admin | `users_single_admin` unique index; `create-admin.js` | 0 (DB), 1 (API) | Done |
| FR-04 | Students and the admin use the same login screen; the app redirects by role | Auth module + `/login` + protected routes | 1–2 | Done |
| FR-05 | Authorization is enforced server-side on every request | `authenticate` / `requireRole` | 1 | Partial (auth routes; domain routes pending) |
| FR-06 | One student can never read or mutate another student's data (no IDOR) | Ownership checks required when domain routes are built | 3–4 | Planned |
| FR-07 | Passwords hashed with bcrypt (cost 12); sessions in httpOnly cookies; CSRF protection | Auth module, `user_sessions` | 1 | Done |
| FR-08 | Login and registration are rate-limited | `express-rate-limit` | 7 | Planned |
| FR-09 | Failed logins and all account events are audited | `audit_logs` | 1 | Done (auth events) |

### 1.2 Campus resources

| ID | Requirement | Enforced by / where | Phase | Status |
|---|---|---|---|---|
| FR-10 | Catalogue of real IIITDM Kurnool rooms/labs across CS, EC, ME, and seminar complex | `resources` + seeds | 0 | Done (25 resources) |
| FR-11 | Admin can add, edit, verify, and deactivate resources; deletion is soft (`is_active = false`) | Admin API + FK-safe soft delete | 3 | Planned |
| FR-12 | Floor/block data may be missing until confirmed; admin can correct it | Nullable `floor`, `block_code`; `data_verified` | 0 | Done |
| FR-13 | Resource photos stored as BLOBs (BYTEA), served by an image endpoint, never in list JSON | `resource_images` | 0 (DB), 3 (API/UI) | Partial |
| FR-14 | Placeholder visuals until real photos are supplied | UI placeholder by room code | 2–3 | Planned |
| FR-15 | Amenities are a many-to-many relationship, not a CSV column | `amenities`, `resource_amenities` | 0 | Done |
| FR-16 | Search and filter by block, kind, capacity, amenities, availability | API + indexes | 3 | Planned |

### 1.3 Reservations

| ID | Requirement | Enforced by / where | Phase | Status |
|---|---|---|---|---|
| FR-17 | Bookings allowed only on Saturday and Sunday, evaluated in IST | `reservation_weekend_start/end` CHECK | 0 | Done |
| FR-18 | No overlapping bookings for one resource | `no_overlapping_reservations` GiST exclusion | 0 | Done |
| FR-19 | 15-minute changeover between bookings | `buffer_end` + exclusion range | 0 | Done |
| FR-20 | Maximum booking duration is **4 hours** | `reservation_duration` CHECK | 0 | Done |
| FR-21 | Minimum duration 30 minutes | `reservation_duration` CHECK | 0 | Done |
| FR-22 | No extensions: a booked slot cannot be moved | `prevent_reservation_slot_change()` | 0 | Done |
| FR-23 | Purpose, title, and a meaningful description are mandatory | CHECK constraints | 0 | Done |
| FR-24 | Expected attendance mandatory; cannot exceed room capacity | Trigger `validate_reservation()` | 0 | Done |
| FR-25 | Krishna hall only for >150 attendees; Thungabhadra/Hundri only for >80 | `min_occupancy` + trigger | 0 | Done |
| FR-26 | Overlapping maintenance blocks a booking | Trigger `validate_reservation()` | 0 | Done |
| FR-27 | Maintenance windows cannot overlap each other | `no_overlapping_maintenance` | 0 | Done |
| FR-28 | Only legal status transitions are allowed | `validate_reservation_status()` | 0 | Done |
| FR-29 | Students cancel only their own bookings; admin cancels any with a reason | API ownership checks; `cancellation_reason` CHECK | 1–3 | Partial |
| FR-30 | Past slots cannot be created; no booking in the past | API validation | 3 | Planned |
| FR-31 | All date logic uses Asia/Kolkata; database stores TIMESTAMPTZ | Schema + frontend time helpers | 0 (DB), 2 (UI) | Partial |

### 1.4 Entry fees, teams, and payments

| ID | Requirement | Enforced by / where | Phase | Status |
|---|---|---|---|---|
| FR-32 | A paid event must explicitly disclose that there is a fee, the amount, the basis (per person/team), and what it covers | `reservation_fee_details_required`, `has_entry_fee`, `entry_fee_amount`, `fee_basis` | 0 | Done |
| FR-33 | Events can be individual or team; team events declare a maximum team size | `participation_mode`, `max_team_size`, `reservation_team_rules` | 0 | Done |
| FR-34 | A team registration records team name, team size, and every member's roll number. A member may be invited by roll number before they create an account; the account is linked automatically when they register | `event_registrations`, `registration_members`, `resolve_registration_member()`, `link_pending_registration_members()` | 0 (DB), 4 (API/UI) | Partial |
| FR-35 | The amount is computed server-side from the event price and team size; the client cannot set it | `validate_registration()` | 0 | Done |
| FR-36 | Capacity counts teams as well as individuals; last seats cannot be oversold | Trigger with reservation row lock | 0 | Done |
| FR-37 | Every payment is a ledger row with amount in paise, INR, provider reference, and **unique idempotency key** | `fee_transactions` | 0 (DB), 4 (API) | Partial |
| FR-38 | Payment state is `initiated → succeeded / failed`; a settled payment cannot change state again | `validate_fee_transaction_status()` | 0 | Done |
| FR-39 | A payment and its registration state change are all-or-nothing in one transaction | Outcome trigger + API transaction | 0 (DB), 4 (API) | Partial |
| FR-40 | A failed charge cancels the registration and releases the seat | `apply_fee_transaction_outcome()` | 0 | Done |
| FR-41 | Refunds reference the successful charge, cannot exceed it, and release the seat | `validate_fee_transaction()` + outcome trigger | 0 | Done |
| FR-42 | At most one successful charge and one successful refund per registration | Partial unique index | 0 | Done |
| FR-43 | Transaction logs are append-only and retained for at least 7 days | `fee_transaction_events` + `purge_fee_events_older_than()` (minimum 7) | 0 | Done |
| FR-44 | Payment gateway is a sandbox in this phase; the schema supports a real signed webhook later | `provider` column + ADR | 4 | Planned |
| FR-45 | Free events cannot create payment transactions | `validate_fee_transaction()` | 0 | Done |

### 1.5 Peer learning

| ID | Requirement | Enforced by / where | Phase | Status |
|---|---|---|---|---|
| FR-46 | Students publish library learning events with a title, description, IST start/end time, and capacity ≤4 | `learning_listings` | 0 (DB), 4 (API/UI) | Done |
| FR-47 | Students register directly for a timed library learning event; the first four registrations succeed | `learning_requests` + row lock + capacity trigger | 0 (DB), 4 | Done |
| FR-48 | Larger teaching uses a booked classroom/lab public event, not a library learning listing | `reservations` + event registration service | 3–4 | Done |
| FR-49 | Session times must match the linked reservation; teacher ownership is checked | `validate_session_reservation()` | 0 | Done |
| FR-50 | Library-event capacity cannot be oversold; the fifth registration is rejected | Listing-row lock + capacity trigger | 4 | Done |
| FR-51 | Library peer learning uses direct FCFS registration; no approval queue or waitlist | `learning_requests` registration rows | 4 | Done |
| FR-51a | Hosts can cancel library learning events; learners and event attendees can unregister and release their place | ownership-scoped API + registration state transitions | 3–4 | Done |
| FR-52 | Learners can review only sessions they attended and that are completed | `validate_review()` | 0 | Done |
| FR-53 | Full-text search over listings | `search_vector` + GIN index | 0 (DB), 4 (UI) | Partial |
| FR-54 | In-app notifications for request/session/waitlist events | `notifications` | 0 (DB), 4/5 | Partial |

### 1.6 Equipment

| ID | Requirement | Enforced by / where | Phase | Status |
|---|---|---|---|---|
| FR-55 | Borrowable equipment catalogue with quantities (welding, soldering, resistors, capacitors, etc.) | `equipment` + seeds | 0 | Done (7 items) |
| FR-56 | Borrowing decrements availability transactionally; returning restores it; stock never negative | `equipment_loans` + CHECK + service transaction | 0 (DB), 4 | Partial |
| FR-57 | Overdue loans are visible and notified | `loan_status`, `due_at` | 4 | Planned |

### 1.7 Admin and audit

| ID | Requirement | Enforced by / where | Phase | Status |
|---|---|---|---|---|
| FR-58 | Admin dashboard: live counts, reservations, utilization, users, maintenance, equipment | Admin module (`/admin/*`) | 5 | Done |
| FR-59 | DBMS lab is admin-only and read-only; no student navigation entry | `/admin/lab` + `requireRole('admin')` | 5 | Done |
| FR-60 | Every state change writes an audit row with actor, entity, action, JSONB details | `audit_logs` + `logAudit()` | 0 (DB), 1+ (API) | Done |
| FR-61 | Evaluation reports (popular skills, leaderboard, utilization, pending requests) | Views (`v_resource_utilization`) + DBMS Lab | 5 | Done |
| FR-62 | Admin can cancel any booking only with a recorded reason | `cancellation_reason` + `validateBody` | 0 (DB), 5 | Done |

### 1.8 Usability

| ID | Requirement | Enforced by / where | Phase | Status |
|---|---|---|---|---|
| FR-63 | After login the user sees "What do you want to do?" with three primary actions | App shell + dashboard | 2 | Done (actions labelled by phase) |
| FR-64 | Guided booking flow: building → room → date → slot → details → confirm | Booking wizard | 3 | Planned |
| FR-65 | A help/onboarding panel explains the rules (weekend only, 15-min gap, 4-hour cap, fees) | Landing rules section + dashboard panel | 2 | Partial (full help centre later) |
| FR-66 | "My bookings", "My sessions", "My loans" are first-class pages | Account area | 3–4 | Planned |
| FR-67 | Empty, loading, and error states exist for every async view | Design system + route guards | 2 | Partial (auth + bootstrap done) |

---

## 2. Design requirements

| ID | Requirement | Notes |
|---|---|---|
| DR-01 | The UI must not look AI-generated: no gradients-for-decoration, no emoji headings, no fake stats, no "Module A/B" labels | Restrained, content-first |
| DR-02 | One design system: spacing scale, type scale, colour tokens, reusable primitives | Tailwind + tokens |
| DR-03 | No inline styles and no hard-coded hex colours in page components | Review criterion |
| DR-04 | Clear visual hierarchy; one primary action per screen | Especially the booking flow |
| DR-05 | Fully responsive from 360 px to 1440 px; tables become cards on mobile | Test at 390 and 1280 |
| DR-06 | WCAG AA contrast, visible focus rings, keyboard navigation, labelled inputs | Accessibility |
| DR-07 | Real loading, empty, error, and success states — never silent mock data | Linked to NFR-03 |
| DR-08 | Role-aware shell: students see tasks; admin sees operations | Separate nav |
| DR-09 | No DBMS lab or SQL output anywhere in the student experience | Admin-only diagnostics |
| DR-10 | Room imagery and placeholders are consistent; no broken image icons | Placeholder by room code |
| DR-11 | Copy is plain, specific, and calm; no marketing superlatives | Content review |
| DR-12 | Admin tables prioritise density and scanability over decoration | Operations UX |
| DR-13 | Theme direction is "smooth and aesthetic", to be approved visually in Phase 2 | Client sign-off |

---

## 3. Non-functional requirements

| ID | Requirement | How it is met |
|---|---|---|
| NFR-01 | Security: hashed passwords, httpOnly cookies, CSRF, RBAC, ownership checks, parameterized SQL, upload validation | Auth module + tests |
| NFR-02 | Data integrity is enforced by the database, not only the API | 53 schema assertions |
| NFR-03 | No mock fallbacks: a database outage returns `503` | Service rewrite in Phase 1 |
| NFR-04 | Reproducible setup: new clone → running database in one documented flow | `db:setup` + `database/README.md` |
| NFR-05 | Migrations are forward-only and checksummed | `schema_migrations` |
| NFR-06 | Testability: app factory without `listen`, integration tests, concurrency scripts | Phase 1/7 |
| NFR-07 | Observability: structured logs + audit trail | Phase 1 |
| NFR-08 | Performance: catalogue queries < 50 ms on seed data; indexed filters; no N+1 | Indexes + query review |
| NFR-09 | Portability: Windows/PowerShell first-class; no Docker-CLI dependency for migrations | Node scripts |
| NFR-10 | Documentation stays in sync with code | Phase gate checklist |

---

## 4. Decisions

| ID | Decision | Rationale | Reference |
|---|---|---|---|
| D-01 | Rebuild in phases instead of patching v1 | v1 has no auth, no routing, mock fallbacks, public DBMS tab | `00-workflow.md` |
| D-02 | PostgreSQL + raw SQL, no ORM | The project is graded on SQL and DBMS concepts | ADR 0003 |
| D-03 | httpOnly cookie sessions + rotating refresh tokens | Security; v1 stored JWT in localStorage | ADR 0001 |
| D-04 | Images as BYTEA in a separate table | BLOB/TOAST demonstration without bloating lists | ADR 0002 |
| D-05 | Numbered forward-only migrations + checksums | Reproducibility across teammates | ADR 0003 |
| D-06 | Weekend-only bookings with a 15-minute padded exclusion range | Requested; concurrency-safe | ADR 0004 |
| D-07 | DBMS lab admin-only; concepts live in `docs/` | Requested; keeps student UI clean | `02-product-spec.md` |
| D-08 | Exactly one admin, enforced by a partial unique index | Requested; removes v1 admin self-registration | Migration 008 |
| D-09 | Maximum booking duration 4 hours | Requested change from 8 | Migration 010 |
| D-10 | Money in paise, idempotency keys, state machine, ledger | Real-world payment correctness | Migration 010 |
| D-11 | Fee event log immutable, retention minimum 7 days | Requested | Migration 010 |
| D-12 | Fee details required whenever a fee is charged; team metadata required for team events | Requested | Migration 010 |
| D-13 | Seed baseline resources are committed; personal data is never committed | Teammates clone and get the same catalogue | `database/README.md` |
| D-14 | Docker does not auto-run SQL; `npm run db:setup` is the only path | Prevents schema drift between laptops | `docker-compose.yml` |
| D-15 | v2 is built in `seatsync_v2` until Phase 1 cutover | Keeps the old app runnable during the rebuild | `00-workflow.md` |
| D-16 | No mock/fallback data in v2 services | A failing query must be visible | `01-architecture.md` |
| D-17 | Payment provider is a sandbox; ledger shape supports a real webhook later | No gateway credentials; still demonstrates transactions | `02-product-spec.md` |
| D-18 | `.env` is local-only and gitignored; `.env.example` holds placeholders; `npm run env:init` generates real local secrets | Users may commit safely; shared clones never receive secrets | `03-setup.md` |
| D-19 | Double-submit CSRF on every unsafe request | Cookie auth needs CSRF protection | `middleware/csrf.js` |
| D-20 | Refresh tokens rotate; reuse revokes the whole session family | Session-theft detection | `auth.service.js` |
| D-21 | Cutover from `seatsync_v2` to `seatsync_db` at Phase 3 | Keep v1 data until the new UI exists | `00-workflow.md` |
| D-22 | Warm paper/forest/clay design system; no gradients, emoji, or fake data | Requested non-AI, real-world look | `05-design-system.md` |
| D-23 | v1 UI removed from the working tree | Remove dead code from the shipped app; history preserves the reference | `05-design-system.md` |

---

## 5. Progress

### Phase 0 — complete (2026-10-30)

- 12 migrations, 3 seed files, 25 tables, 7 views, 25 triggers, 18 enums.
- 25 IIITDM resources, 11 amenities, 7 equipment items, 8 skills.
- 53/53 schema assertions passing.
- Docs: product spec, architecture, setup, workflow, handoff, 4 ADRs, DBMS concept map, this register.
- No UI changes. No API changes.

### Phase 1 — complete (2026-10-30)

1. Env validation, app factory, structured logging, central errors — done.
2. Auth: register (roll-derived email), login, refresh, logout, CSRF, RBAC — done.
3. Ownership checks — pending until domain routes exist (Phases 3–4).
4. Cut over to `seatsync_db` — deferred to Phase 3; app currently uses `seatsync_v2`.
5. Auth integration tests — **16/16 passing**.
6. No UI changes.

### Phase 2 — built, awaiting visual review

1. Design tokens, typography, UI primitives — done (`src/index.css`).
2. Landing page, login/register, route guards, app shell — done and wired to the auth API.
3. Loading, empty, error, onboarding states — auth/bootstrap done; full help centre later.
4. First visible UI change — done; v1 screens removed (recoverable from git history).
5. `tsc --noEmit` passes. The real bundle was rendered in headless Edge against the auth API;
   captures are in `docs/assets/ui/`. Vite's own build is blocked only by the agent sandbox's
   esbuild child-process restriction; run it on the host.

### Phase 3 — complete

Catalogue, room detail/schedule/image endpoints, booking/cancellation, My Bookings, and the admin resource/maintenance APIs are implemented.

### Phase 4 — complete

Library learning events with direct four-place FCFS registration and IST timing, plus transactional equipment loans and returns, are implemented with matching student UI.

### Phase 5 — complete (2026-11-03)

1. Admin portal routes & navigation (`/admin/*`) strictly role-gated by `requireRole('admin')` and `<RequireAdmin>`.
2. Admin operational views:
   - Overview with live metrics, utilization leaderboards (`v_resource_utilization`), and recent audit entries.
   - Facility Resources management: create facility, edit capacity/details, BYTEA image BLOB upload modal.
   - Centralized Bookings management: filterable campus bookings list, administrative cancellation with mandatory reason.
   - Maintenance scheduling: calendar window creation with overlap alerts, conflict detection, and deletion.
   - Equipment inventory & campus loan tracking: stock adjustments, status tracking (active/overdue/returned).
   - User account administration: roll numbers, departments, suspension/reactivation toggling, and admin account immutability.
3. DBMS Lab Diagnostics workbench (`/admin/lab`):
   - Tables & Storage catalog (`pg_total_relation_size`, live tuple counts, relpages).
   - Index catalog (`btree`, `gist` exclusion, `gin` tsvector, partial unique).
   - Integrity Constraints catalog (`CHECK`, foreign keys, exclusion constraints).
   - EXPLAIN ANALYZE workbench with preset queries, execution timing, and strict read-only SELECT guard.
   - Concurrency & ACID status: active GiST exclusion constraints and database trigger inspection.
   - Audit Explorer: filterable entity history with structured JSONB state changes.
4. Comprehensive integration test suite: `backend/tests/test-phase5.js` — **30/30 passing**.
5. Frontend TypeScript build: `tsc && vite build` — **0 errors**.

---

## 6. To be made — immediate checklist

- [x] Approve A1: programme `1` = B.Tech, `2` = M.Tech, `5` = Dual Degree.
- [x] Allow team members to be invited by roll number before they have an account.
- [ ] Approve or correct A2 (admin email).
- [ ] Confirm capacities/floors; AD classrooms currently unassigned to a block.
- [ ] Supply real room/lab photos (placeholders until then).
- [ ] Approve Phase 2 visual direction before component build.
- [ ] Choose whether equipment borrowing is Phase 4 or deferred.
- [ ] Decide real payment provider (if any) for the final demo.

---

## 7. Traceability summary

| Requirement group | Primary database objects | Verification |
|---|---|---|
| Identity | `users`, `user_sessions`, `users_single_admin` | `db:verify` cases 1–5 + `test:auth` (16 assertions) |
| Resources | `resources`, `amenities`, `resource_amenities`, `resource_images` | Seed counts + image tests |
| Reservations | `reservations`, exclusion constraint, 5 triggers | `db:verify` cases 6–23 |
| Fees/teams | `event_registrations`, `registration_members`, `fee_transactions`, `fee_transaction_events` | `db:verify` cases 32–53 |
| Learning | `learning_*`, `session_participants`, `session_waitlist`, `session_reviews` | `db:verify` cases 28–31 |
| Equipment | `equipment`, `equipment_loans` | Stock constraint test |
| Audit | `audit_logs`, `fee_transaction_events` | Append-only tests |
| UI | `frontend/src/**` | `tsc --noEmit`, manual visual review |
