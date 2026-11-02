# Architecture

## 1. Stack

| Layer | Choice | Reason |
|---|---|---|
| Database | PostgreSQL 16 (Docker) | Constraints, exclusion constraints, triggers, `EXPLAIN`, window functions |
| Backend | Node.js 22 + Express 4 | Small, explicit, easy to explain in a viva |
| DB access | `pg` with hand-written SQL | The project must show SQL competence |
| Validation | `zod` | One schema per request, errors mapped centrally |
| Auth | JWT in httpOnly cookies + rotating refresh session rows | Security without a third-party identity provider |
| Frontend | React 18 + TypeScript + Vite | Existing choice, fast |
| Routing | React Router 7 | Real URLs, deep links, protected routes |
| Server state | React Context + typed fetch client; TanStack Query planned for Phase 3 | Session bootstrap needs no cache yet; avoid premature dependencies |
| Forms | Controlled React inputs + server-side zod validation | One source of truth; client checks mirror the server |
| Styling | Hand-authored CSS design system (`src/index.css`) | Full control, no utility-class noise; documented in `05-design-system.md` |
| Logging | JSON console logs + request id | Structured logs without an extra dependency |

No ORM, no GraphQL, no microservices, no websockets.

---

## 2. Backend layout

```
backend/
  src/
    app.js                  # express app; no listen (testable)
    server.js               # listen, graceful shutdown
    config/
      env.js                # zod-validated environment
      db.js                 # pool + query + withTransaction (retry on 40001/40P01)
    middleware/
      auth.js               # requireAuth / optionalAuth
      roles.js              # requireRole('admin')
      validate.js           # zod request validation
      errors.js             # central error mapping (PG codes -> HTTP)
      requestId.js
    modules/
      auth/                 # routes, controller, service, schema
      resources/            # catalogue, images, maintenance
      bookings/             # reservations + availability
      learning/             # timed library events and four-place FCFS registration
      equipment/            # catalogue + loans
      admin/                # users, stats, lab
    lib/
      time.js               # IST helpers, weekend predicate
      pagination.js
      audit.js
  migrations -> ../database/migrations (runner reads the shared directory)
  tests/
```

Each module owns its route file, controller, service, and zod schema. Controllers do HTTP
only; services own transactions; no SQL in controllers.

### Request lifecycle

```
request
  -> requestId
  -> cookie/session auth  (loads user, rejects inactive)
  -> role guard
  -> zod validation
  -> controller
  -> service (withTransaction)
  -> pg pool
  -> response envelope
  -> error middleware (maps 23P01, 23505, 23514, 23503, 40001, 40P01)
```

### Response envelope

```json
{ "success": true, "data": ... }
{ "success": false, "error": "BookingConflict", "message": "...", "details": ... }
```

### Transactions and retries

`withTransaction(async (client) => ...)` handles `BEGIN`/`COMMIT`/`ROLLBACK`. It retries at
most twice on serialization failure (`40001`) and deadlock (`40P01`). Lock order is fixed:
**resource → listing → session → request → participant**. This is documented in
`docs/dbms/05-concurrency.md`.

---

## 3. Frontend layout

```
frontend/src/
  app/App.tsx              # routes, auth provider, scroll restoration
  components/
    Brand.tsx
    AuthLayout.tsx
    AppShell.tsx
    RequireAuth.tsx        # loading gate + redirect
  context/AuthContext.tsx  # session bootstrap, login, register, logout
  lib/api.ts               # typed fetch, CSRF, refresh retry
  pages/
    LandingPage.tsx
    LoginPage.tsx
    RegisterPage.tsx
    DashboardPage.tsx
    NotFoundPage.tsx
  index.css                # tokens + components + responsive rules
```

Rules:

- Pages compose components; API access goes through `lib/api.ts`.
- Every async view has loading, empty, error, and success states.
- No inline styles except dynamic values.
- No emoji in product UI; icons come from `lucide-react`.
- v1 screens were removed from the working tree in Phase 2; git history retains them.

---

## 4. Database layout

Ten domains, split into numbered migrations:

| Migration | Contents |
|---|---|
| `001_foundation.sql` | extensions, `blocks`, `updated_at` helper |
| `002_identity.sql` | `users`, `user_sessions` |
| `003_resources.sql` | `amenities`, `resources`, `resource_amenities`, `resource_images`, `equipment`, `equipment_loans`, `resource_maintenance` |
| `004_reservations.sql` | `reservations`, validation trigger, indexes |
| `005_learning.sql` | `skills`, `learning_listings`, `learning_requests`, `learning_sessions`, `session_participants`, `session_waitlist`, `session_reviews` |
| `006_audit_notifications.sql` | `audit_logs`, `notifications` |
| `007_views.sql` | catalogue, utilization, roster, upcoming sessions |
| `008_integrity_extras.sql` | single-admin partial unique index |
| `009_fix_fee_constraint.sql` | NULL-safe fee CHECK |
| `010_fees_teams_payments.sql` | registrations, members, fee ledger, retention |
| `011_pending_team_members.sql` | invite-by-roll memberships |
| `012_fix_member_resolution.sql` | canonical roll copy in the member trigger |

Seeds are separate (`database/seeds/*.sql`) and idempotent. The admin is created by a script
because it needs bcrypt hashing.

---

## 5. Security model

- Session cookie: `HttpOnly`, `SameSite=Lax`, `Secure` in production, signed JWT access token
  (15 min) + opaque refresh token stored hashed in `user_sessions` (7 days, rotated).
- CSRF: double-submit token for `POST/PATCH/DELETE`, compared in constant time.
- Authorization: `requireRole` plus ownership checks in the service layer (`WHERE user_id = $1`).
- SQL injection: parameterized queries only; no string interpolation of user input.
- Uploads: MIME sniffing, 5 MB cap, no SVG, image bytes never returned in JSON.
- Rate limiting: auth endpoints in Phase 7 (`express-rate-limit`, last dependency installed).
- Logging: never log passwords, tokens, cookies, or image bytes.

---

## 6. Time handling

- Database: `TIMESTAMPTZ` only. No `TIMESTAMP` columns.
- Weekend predicate: `EXTRACT(ISODOW FROM ts AT TIME ZONE 'Asia/Kolkata') IN (6, 7)`.
- Frontend: all formatting through `lib/time.ts`, `timeZone: 'Asia/Kolkata'`.
- Tests must assert the weekend boundary in IST, not in the machine's timezone.

---

## 7. Testing strategy

| Level | Tool | Scope |
|---|---|---|
| Unit | Vitest | time helpers, validation schemas |
| Integration | Vitest + Supertest + real Postgres | auth, bookings, capacity, isolation |
| Concurrency | Node scripts | overlapping bookings, last seat, waitlist promotion, deadlock retry |
| UI smoke | Playwright (optional) | login -> book -> cancel |

The database used by tests is `seatsync_test`, recreated per run. Tests never touch dev data.
