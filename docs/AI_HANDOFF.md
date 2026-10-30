# AI / developer handoff

> Last updated: **Phase 2 built (awaiting visual review)**.
> Read this before changing anything. Then read `docs/00-workflow.md` and
> `docs/02-product-spec.md`.

## 1. Where things stand

- **Phase 0 and Phase 1 are complete. Phase 2 is built and ready for visual review.**
- Database: 12 migrations applied to **`seatsync_v2`**; 53/53 schema assertions pass.
- API: auth endpoints only (`/api/auth/csrf`, `/register`, `/login`, `/refresh`, `/logout`,
  `/me`) plus `/api/health`; 16/16 auth assertions pass.
- Frontend: new landing, login, registration, protected app shell, dashboard, and 404.
  The v1 screens were removed from the working tree (git history has them).
- The app still uses `seatsync_v2`; cutover to `seatsync_db` is Phase 3.
- Rooms, learning, equipment, and admin screens are labelled "Soon" and are not implemented.

## 2. The next action

Start **Phase 3**:

1. Cut over `.env` and the migration/seed run to `seatsync_db`.
2. Build resource APIs: catalogue, filters, schedule, image endpoint.
3. Build the booking flow and "My bookings" screens against the real schema.
4. Admin resource CRUD and maintenance.
5. Replace the dashboard "Soon" cards with live counts.

## 3. Invariants — do not break

1. **Authorization is server-side.** Never trust `userId` from a request body or query.
2. **The exclusion constraint is the final authority on double booking.** Do not "solve"
   conflicts only in JavaScript. `buffer_end` (end + 15 min) is maintained by trigger.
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
frontend/src/app/App.tsx
frontend/src/context/AuthContext.tsx
frontend/src/lib/api.ts
frontend/src/components/
frontend/src/pages/
frontend/src/index.css
docs/...
```
