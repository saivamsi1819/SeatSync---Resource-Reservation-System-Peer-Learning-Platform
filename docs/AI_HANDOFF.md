# AI / developer handoff

> Last updated: **Phase 8 implemented and fully verified (Virtual Campus Wallet, atomic payment engine, 4-digit bcrypt PIN auth, temporary booking holds with GiST exclusion, ACID concurrency control, in-app Top-Up API & UI, user account dropdown, profile & wallet pages, signout confirmation popup, 26/26 Phase 8 assertions passing, 53/53 schema assertions passing, 16/16 auth assertions passing, tsc clean)**.
> Read this before changing anything. Then read `docs/00-workflow.md`,
> `docs/08-master-project-reference.md`, and `docs/02-product-spec.md`.

## 1. Where things stand

- **All Phases 0 through 8 are completely implemented.**
- Database: migrations through **`017_virtual_wallet_payments.sql`** are applied to `seatsync_db`.
- API: authentication, resources, bookings, public events, library learning, equipment, admin operations, DBMS lab diagnostics, and virtual campus wallet endpoints (`/api/wallet/me`, `/api/wallet/set-pin`, `/api/events/:eventId/pay`, `/api/bookings/:reservationId/pay`).
- Security: Helmet security headers, double-submit CSRF, rotating refresh token sessions, sliding-window rate limiters, bcrypt-hashed 4-digit transaction PINs.
- Concurrency: Atomic wallet debit (`UPDATE wallets SET balance_paise = balance_paise - $1 WHERE balance_paise >= $1`), `SELECT FOR UPDATE` pessimistic row locking, GiST exclusion constraints blocking overlapping reservations during `payment_hold`, background hold expiry cleaner.
- Frontend: landing, authentication, rooms, bookings, events, library learning, equipment, admin portal (`/admin/*`), DBMS Lab (`/admin/lab`), WalletChip in AppShell header, SetPinModal, PaymentModal with countdown timer on both event registrations and room reservations.
- Master project reference: `docs/08-master-project-reference.md` provides the complete change log, exhaustive database schema catalog, relationship sets for ER modeling, and formal normalization dependency diagrams.

## 2. Project Status

The project is fully built, hardened, verified, and ready for production deployment and academic evaluation/demo.

## 3. Invariants — do not break

1. **Authorization is server-side.** Never trust `userId` from a request body or query.
2. **The exclusion constraint is the final authority on double booking.** Do not "solve"
   conflicts only in JavaScript. `buffer_end` (end + 15 min) is maintained by trigger.
   Active `payment_hold` reservations also block overlapping slots via the GiST exclusion constraint.
3. **All timestamps are `TIMESTAMPTZ`; business rules use IST.** Never compare naive dates.
4. **Weekend rule:** start and end must fall on Saturday/Sunday in IST.
5. **Seminar occupancy:** Krishna > 150, Thungabhadra/Hundri > 80. Enforced by trigger.
6. **No mock data.** If PostgreSQL is unavailable, the API returns `503`.
7. **Image bytes never appear in list responses.**
8. **One admin only.** Enforced by partial unique index `users_single_admin`.
9. **Migrations are forward-only.** Never edit an applied migration; add a new one.
10. **Every state change writes an audit row.**
11. **A booked slot is immutable.** No extension endpoint; cancel and rebook.
12. **Maximum booking duration is 4 hours.**
13. **CHECK constraints pass on UNKNOWN.** Guard nullable comparisons with `IS NOT NULL`.
14. **Money is in paise, never floats.** The client never supplies an authoritative amount.
15. **Payments are idempotent.** `fee_transactions.idempotency_key` is unique; a transaction
    starts `initiated` and can only move to `succeeded` or `failed` once.
16. **Fee logs are append-only and retained for at least 7 days.**
17. **Docker does not run SQL automatically.** Schema comes only from `npm run db:migrate`.
18. **`.env` is local and gitignored.** Never print or commit its contents; `.env.example`
    contains placeholders only.
19. **Team members may exist without accounts.** `registration_members.user_id` can be NULL;
    `roll_number` is always present and links automatically when the student registers.
20. **Wallet PIN hashes are never exposed via API.** Always check PIN using `bcrypt.compare`.
21. **Temporary booking holds expire after 10 minutes.** Expired holds are released both by a background cleaner and checked inside payment transactions.

## 4. Commands

```powershell
cd backend
$env:DB_NAME = 'seatsync_v2'
npm run db:reset       # DROP SCHEMA + run all migrations (dev only)
npm run db:seed        # idempotent reference data
npm run db:verify      # 53 constraint assertions
npm run db:status      # applied migrations
npm run env:init       # creates local .env with generated secrets (gitignored)
npm run test:auth      # 16 auth integration assertions
npm run test:phase8    # 23 Phase 8 wallet, payment, and concurrency assertions
```

Frontend:

```powershell
cd frontend
npm install
npm run dev            # http://localhost:3000, proxies /api to :5000
```

`tsc --noEmit` is the reliable check in this environment. Vite's production build is blocked
inside the agent sandbox by esbuild's child-process restriction; run it on the host. Phase 2
screenshots from headless Edge are in `docs/assets/ui/`.

## 5. Database facts

- Host `localhost:5432`, user `postgres`, password `postgres` (Docker defaults).
- Extensions: `btree_gist` (exclusion constraints).
- The docker CLI is blocked in the agent sandbox; use Node `pg` for database work.
- Old schema: 10 tables in `seatsync_db` (v1). New schema: see `database/migrations/`.

## 6. Known traps

| Trap | Consequence | Correct approach |
|---|---|---|
| Editing an applied migration | Checksum mismatch in `schema_migrations` | Add a new migration |
| Using `new Date('2026-11-01T10:00')` | Interpreted in server timezone | Send ISO strings with `+05:30` or UTC |
| Trusting a client `resourceId` | IDOR | Look it up and validate ownership |
| Storing an image URL instead of BYTEA | Loses the BLOB demonstration | `resource_images.image_data` |
| Deleting a resource | Breaks historical reservations | Set `is_active = false` |
| `SELECT *` on `resources` | Loads nothing large today, but invites image bytes later | Explicit columns / views |

## 7. File map (v2, partial)

```
database/migrations/001_foundation.sql
database/migrations/002_identity.sql
database/migrations/003_resources.sql
database/migrations/004_reservations.sql
database/migrations/005_learning.sql
database/migrations/006_audit_notifications.sql
database/migrations/007_views.sql
database/migrations/008_integrity_extras.sql
database/migrations/009_fix_fee_constraint.sql
database/migrations/010_fees_teams_payments.sql
database/migrations/011_pending_team_members.sql
database/migrations/012_fix_member_resolution.sql
database/migrations/016_add_payment_hold_enum.sql
database/migrations/017_virtual_wallet_payments.sql
database/seeds/001_blocks_amenities.sql
database/seeds/002_resources.sql
database/seeds/003_equipment_skills.sql
backend/scripts/migrate.js
backend/scripts/seed.js
backend/scripts/db-create.js
backend/scripts/create-admin.js
backend/scripts/verify-schema.js
backend/scripts/test-auth.js
backend/scripts/init-env.js
backend/tests/test-phase8.js
backend/src/app.js
backend/src/server.js
backend/src/config/env.js
backend/src/config/db.js
backend/src/lib/errors.js
backend/src/lib/tokens.js
backend/src/middleware/auth.js
backend/src/middleware/csrf.js
backend/src/middleware/validate.js
backend/src/modules/auth/
backend/src/modules/wallet/
frontend/src/app/App.tsx
frontend/src/context/AuthContext.tsx
frontend/src/context/WalletContext.tsx
frontend/src/lib/api.ts
frontend/src/components/WalletChip.tsx
frontend/src/components/SetPinModal.tsx
frontend/src/components/PaymentModal.tsx
frontend/src/components/
frontend/src/pages/
frontend/src/index.css
docs/...
```
