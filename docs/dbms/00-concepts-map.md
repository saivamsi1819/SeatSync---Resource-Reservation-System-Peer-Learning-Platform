# DBMS concepts — where they live

This is the quick-reference map for the viva. Every row points at real code or a real
constraint in the database. The long explanations and theory live in the sibling files
(written in Phase 6); this map is the index.

Legend: **Done** = present in the v2 schema and verified; **Phase N** = planned and tracked in
`docs/00-workflow.md`.

| # | Concept | Where it is implemented | How to demonstrate | Status |
|---|---|---|---|---|
| 1 | **ER model** | `database/migrations/002`–`005`; entities, 1:N FKs, M:N via `resource_amenities` and `session_participants` | Draw the diagram; point at each FK | Schema done, diagram Phase 6 |
| 2 | **Relational model / keys** | `users` (`user_id` PK, `email` and `roll_number` candidate keys), composite PK `(session_id, learner_id)`, composite FK `(request_id, listing_id)` | `\d session_participants` | Done |
| 3 | **Functional dependencies** | `roll_number → department, admission_year, program_code` (generated columns); `email → user_id`; `listing_id → teacher_id` | Show the generated columns cannot drift; attribute closure in `docs/dbms/02` | Done |
| 4 | **Normalization (1NF–BCNF)** | No multi-valued columns; amenities are rows, not CSV; `skills.category` kept in `skills` only; participants are rows | Compare v1 `text[]` habits vs v2 tables | Schema done, proofs Phase 6 |
| 5 | **Domain / CHECK constraints** | `users_role_check`, `users_student_identity`, weekend and duration checks on `reservations`, rating `1..5` | `\d+ reservations` | Done |
| 6 | **Entity integrity** | Every table has a PK; no nullable PK columns | `\d` | Done |
| 7 | **Referential integrity** | FKs with deliberate actions: `ON DELETE CASCADE` for child rows, `SET NULL` for audit actors, `RESTRICT` for bookings | Try deleting a referenced resource | Done |
| 8 | **Exclusion constraint (GiST)** | `no_overlapping_reservations` on `(resource_id, tstzrange(start_time, buffer_end))`; `no_overlapping_maintenance` | Two overlapping inserts → `23P01` | Done |
| 9 | **Changeover padding** | `reservations.buffer_end` maintained by `trg_reservation_buffer`; 15-minute gap enforced by the exclusion range | 14-minute gap fails, 15-minute gap passes | Done |
| 10 | **Cross-table validation** | `validate_reservation()` trigger: capacity, seminar minimum, inactive resource, maintenance overlap; `validate_session_reservation()`; `validate_review()` | Book SH-KRISHNA for 100 people → rejected | Done |
| 11 | **State machines** | `validate_reservation_status()` — only legal status transitions | `confirmed → pending` rejected | Done |
| 12 | **Immutability / no overruns** | `prevent_reservation_slot_change()` — booked slot cannot be moved or extended | `UPDATE end_time` rejected | Done |
| 13 | **Transactions / ACID** | `withTransaction()` in the v2 backend (Phase 1); booking + audit in one transaction | Kill the API mid-booking, show no orphan rows | Phase 1/4 |
| 14 | **Concurrency control** | `SELECT … FOR UPDATE` for resources, sessions, listings; exclusion constraint as the safety net | Run the two parallel-booking script | Phase 4 |
| 15 | **Lost update / last seat** | Lock the session row, count participants, insert participant in one transaction | Two learners race for the final seat → one gets `409` | Phase 4 |
| 16 | **Waitlist promotion** | `session_waitlist` + `FOR UPDATE SKIP LOCKED` promotion on cancellation | Fill a session, join waitlist, cancel, observe promotion | Phase 4 |
| 17 | **Serialization** | Fixed lock order (resource → listing → session → request → participant), documented interleaved schedules | Precedence graph in `docs/dbms/06` | Phase 4/6 |
| 18 | **Isolation levels** | `READ COMMITTED` default; `REPEATABLE READ` demo scripts for non-repeatable read/phantoms | Two psql sessions | Phase 6 |
| 19 | **Deadlock handling** | `withTransaction` retries `40001`/`40P01`; consistent lock order avoids most deadlocks | Forced deadlock demo | Phase 4/6 |
| 20 | **Indexing (B-tree)** | `reservations_resource_start_idx`, partial indexes for active bookings, `users_roll_number_unique` | `EXPLAIN (ANALYZE, BUFFERS)` before/after | Done, demo Phase 6 |
| 21 | **Indexing (GIN)** | `listings_search_idx` on the generated `search_vector`; `audit_details_gin_idx` on JSONB | Full-text search query | Done, demo Phase 6 |
| 22 | **Partial index** | `learning_requests_live_unique`, `notifications_unread_idx`, `resource_images_one_primary` | `\d learning_requests` | Done |
| 23 | **Views (logical independence)** | 6 views in `007_views.sql`, including `v_resource_catalogue` and `v_resource_utilization` | `SELECT * FROM v_resource_utilization;` | Done |
| 24 | **Triggers** | `set_updated_at`, buffer, validation, status machine, session consistency, review guard | `SELECT tgname FROM pg_trigger;` | Done |
| 25 | **Stored functions (PL/pgSQL)** | All trigger functions are PL/pgSQL; `fn_book_resource` planned | `\df` | Partial |
| 26 | **BLOB / CLOB** | `resource_images.image_data BYTEA` (BLOB), `TEXT` columns (CLOB equivalent), TOAST | Upload an image; inspect `pg_total_relation_size` | Done |
| 27 | **Three-valued logic** | Migration `009` — a CHECK with a `NULL` comparison evaluates to UNKNOWN and passes; fixed with `IS NOT NULL` | Show the bad and good CHECK | Done |
| 28 | **Generated columns** | `department`, `admission_year`, `program_code`, `search_vector`, `byte_size` | Insert a roll number; derived values appear | Done |
| 29 | **Full-text search** | `to_tsvector('english', …)` + GIN | `search_vector @@ to_tsquery(...)` | Done |
| 30 | **JSONB / polymorphism** | `audit_logs.details JSONB` + GIN index | `details @> '{"resource_id": 3}'` | Done |
| 31 | **User-defined types** | `resource_kind`, `reservation_status`, `reservation_purpose`, `loan_status`, `waitlist_status`, … | `\dT+` | Done |
| 32 | **Role-based security** | `users_single_admin` partial unique index; `requireRole` middleware (Phase 1) | Insert a second admin → `23505` | Schema done, API Phase 1 |
| 33 | **Least privilege** | Application role `seatsync_app` without DDL rights | `\du`, try `DROP TABLE` | Phase 7 |
| 34 | **Backup / recovery** | `pg_dump` of images + data, documented restore | `pg_dump -Fc` | Phase 7 |
| 35 | **Fee ledger / idempotency** | `fee_transactions` with unique `idempotency_key`, paise amounts, state machine | Duplicate key → `23505`; a settled transaction cannot change state | Done |
| 36 | **Atomic business transaction** | `apply_fee_transaction_outcome()` — charge success confirms registration; failure releases the seat; refund refunds | Charge succeeds → registration confirmed; refund → refunded | Done |
| 37 | **Audit retention policy** | `fee_transaction_events` append-only; `purge_fee_events_older_than` refuses < 7 days | Purge 6 days → error; purge 7 days → allowed | Done |
| 38 | **Team aggregation / capacity** | `event_registrations`, `registration_members`, capacity trigger with reservation lock | Register a 2-person team; third member rejected; capacity race safe | Done |
| 39 | **Deferred identity linking** | `registration_members.roll_number`, `resolve_registration_member()`, `link_pending_registration_members()` | Invite by roll with no account; create the account; membership links automatically | Done |

## Live verification harness

`npm run db:verify` runs 53 assertions against the current database: weekend rejection,
overlap rejection, 14 vs 15-minute gaps, 4-hour duration limits, seminar occupancy, capacity,
fee disclosure, slot immutability, status transitions, maintenance conflicts, image limits,
equipment stock, session/reservation consistency, review integrity, team size, price
snapshots, idempotency, double-charge prevention, refunds, and log retention/tampering.

```
53 passed, 0 failed.
```

That output is itself demo material: it proves the database — not the UI — enforces the rules.
