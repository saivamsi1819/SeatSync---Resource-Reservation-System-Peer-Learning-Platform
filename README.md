# SeatSync

**Campus events, room reservation, and peer-study platform for IIITDM Kurnool.**

SeatSync turns booked rooms and labs into registerable campus events. Small peer-learning events
meet in the library, list their time in IST, and fill four first-come-first-served places; larger
teaching uses a booked classroom or lab.

![SeatSync landing page](docs/assets/ui/landing.png)

> 🎓 **Academic Presentation & Viva Resources:**
> - 📊 **[PRESENTATION_GUIDE.md](PRESENTATION_GUIDE.md)** — Slide-by-slide deck structure, speaking points, ER conversion rules, and concurrency explanations for professors and teammates.
> - 📘 **[MASTER_PROJECT_REFERENCE.md](MASTER_PROJECT_REFERENCE.md)** — Complete database catalog (all 20 tables), relationship sets for ER modeling, BCNF normalization proofs, and ASCII dependency diagrams.

---

## Status

| Phase | Scope | Status |
|---|---|---|
| 0 | Database schema, constraints, seeds, migrations | Complete |
| 1 | Authentication API, sessions, CSRF, RBAC foundation | Complete |
| 2 | Design system, landing, login, register, app shell | Complete |
| 3 | Campus catalogue, booking flow, images, admin resources | Complete |
| 4 | Peer learning, sessions, waitlist, equipment loans | Complete |
| 5 | Admin portal and admin-only DBMS lab | Complete |
| 6 | DBMS documentation, demo script, viva questions | Complete |
| 7 | Rate limiting, security and deployment hardening | Complete |
| 8 | Virtual Campus Wallet, atomic payment engine, 4-digit PIN, ACID concurrency control | Complete |

The room, learning, equipment, and administrative portal & DBMS lab screens are live.

---

## What is built

- **Real accounts** — student self-registration from an IIITDM roll number; email is always
  `<roll>@iiitk.ac.in`. Exactly one administrator exists, enforced by a partial unique index.
- **Secure sessions** — bcrypt cost 12, httpOnly access/refresh cookies, hashed revocable
  sessions, refresh-token rotation with reuse detection, and double-submit CSRF.
- **Campus catalogue** — 25 provisional rooms, labs, workshops, and seminar halls across CS, EC,
  ME, and the seminar complex; 11 amenities; 7 equipment items; 8 skills.
- **Booking rules in the database** — weekends only in IST, no overlaps (GiST exclusion),
  15-minute changeover, 4-hour maximum, no slot extensions, capacity and seminar minimum
  occupancy triggers, maintenance conflicts, legal status transitions.
- **Fees and teams** — individual/team events, team names and member roll numbers (accounts
  optional at invitation time), paise-based fee ledger, idempotency keys, refunds, append-only
  fee logs retained for at least seven days.
- **Resource images** — stored as `BYTEA` in PostgreSQL (BLOB demonstration); the image endpoint
  arrives in Phase 3.
- **Administrative portal** — role-gated under `/admin/*` (`requireRole('admin')` and `<RequireAdmin>`); campus overview with utilization leaderboards (`v_resource_utilization`), facility create/edit/BYTEA photo upload, booking management with mandatory cancellation reason, maintenance scheduling with overlap detection, equipment inventory, and user account suspension.
- **Admin DBMS Lab** — read-only diagnostics workbench (`/admin/lab`) displaying PostgreSQL storage footprints and live tuple counts, btree/gist/gin index catalog, integrity constraints catalog (CHECK, FK, GiST exclusion), EXPLAIN ANALYZE workbench with preset queries and mutation rejection, concurrency ACID status, and audit history explorer.
- **Virtual Campus Wallet & Payment System (Phase 8)** — simulated campus wallet with ₹2,000 initial balance credited atomically on student registration; bcrypt-hashed 4-digit transaction PIN; atomic wallet debits with conditional updates; temporary booking holds (`payment_hold`) protected by GiST exclusion constraints preventing double bookings; background hold cleaner; idempotency protection and complete ACID transaction rollback on payment failures.
- **A new UI** — warm paper/forest editorial design, responsive landing, login, registration,
  protected dashboard, 404, loading and error states.

---

## Stack

| Layer | Technology |
|---|---|
| Database | PostgreSQL 16 (Docker), `btree_gist`, PL/pgSQL triggers, views |
| Backend | Node.js 22, Express 4, `pg`, zod, helmet, JWT, bcrypt |
| Frontend | React 18, TypeScript, Vite, React Router 7, lucide-react |
| Styling | Hand-authored design system with CSS tokens |

No ORM. SQL is intentionally visible because the project is assessed on database design.

---

## Quick start

### 1. PostgreSQL

```bash
docker compose up -d
```

This starts an empty PostgreSQL 16 instance on port `5432`. Schema and data come from versioned
migrations, not from Docker init scripts.

### 2. Backend

```bash
cd backend
npm install
npm run env:init        # creates .env with random JWT and admin secrets
npm run db:setup        # create database + migrations + seed catalogue
npm run admin:create    # the single administrator
npm run dev             # http://localhost:5000
```

Open `backend/.env` to read the generated admin password. `.env` is gitignored; never commit it.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev             # http://localhost:3000
```

Open `http://localhost:3000`.

- Register with a valid roll number: `124cs0024`, `124ec0007`, `225me0011`.
- Sign in as the administrator with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `backend/.env`.

> The local development database is currently `seatsync_v2`; cutover to `seatsync_db` happens at
> the start of Phase 3. A fresh clone uses `seatsync_db` from `.env.example` and works with
> `npm run db:setup`.

---

## Verification

```bash
cd backend
npm run db:verify       # 53 database constraint and trigger assertions
npm run test:auth       # 16 authentication/session assertions
```

Frontend:

```bash
cd frontend
npm run build           # tsc + Vite production build
```

Screenshots live in [`docs/assets/ui`](docs/assets/ui).

---

## Repository layout

```
backend/
  src/
    app.js                # express app factory
    server.js             # boot + graceful shutdown
    config/env.js         # zod-validated environment
    config/db.js          # pool + withTransaction retries
    lib/                  # errors, JWT/cookies, async handler
    middleware/           # auth, CSRF, validation, errors, logging
    modules/auth/         # register/login/refresh/logout/me
  scripts/                # env:init, migrations, seed, admin, tests
database/
  migrations/             # 001..012, forward-only
  seeds/                  # IIITDM catalogue, amenities, equipment, skills
docs/                     # architecture, spec, workflow, DBMS map, design system
frontend/
  src/
    app/                  # router and providers
    components/           # brand, auth layout, app shell, route guard
    context/              # session state
    lib/api.ts            # typed fetch, CSRF, single-flight refresh
    pages/                # landing, login, register, dashboard, 404
    index.css             # design tokens and components
```

---

## Security posture

- `.env` is gitignored; only `.env.example` with placeholders is committed.
- No demo accounts, no universal passwords, no hard-coded administrator credentials.
- Administrator creation is a local command reading `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
- Passwords are hashed with bcrypt (cost 12); login timing is equalized for unknown accounts.
- Authorization is server-side on every request; client-side hiding is never trusted.
- SQL is parameterized; errors are mapped centrally; stack traces are hidden in production.
- Uploads (Phase 3) will enforce MIME sniffing and a 5 MB limit.
- Rate limiting is intentionally deferred to Phase 7.

A full pre-push audit, secret policy, history note, and deployment checklist are in
[SECURITY.md](SECURITY.md). Report security issues privately to the project maintainer rather
than opening a public issue.

---

## DBMS concepts

The database is the core of the project. A full map of concepts to code and demonstrations is in
[`docs/dbms/00-concepts-map.md`](docs/dbms/00-concepts-map.md):

ER modelling · functional dependencies · 1NF–BCNF · keys and referential integrity · CHECK and
exclusion constraints · transactions and ACID · row locking · serialization · isolation levels ·
deadlocks and retries · B-tree, partial, covering, GIN and GiST indexes · views · PL/pgSQL
triggers · generated columns · BLOB/CLOB · JSONB · three-valued logic · retention policies.

---

## Documentation

Start with [`docs/README.md`](docs/README.md).

- [Product specification](docs/02-product-spec.md)
- [Architecture](docs/01-architecture.md)
- [Project register (FR/DR/NFR, decisions, progress)](docs/04-project-register.md)
- [Design system and screenshots](docs/05-design-system.md)
- [Setup and troubleshooting](docs/03-setup.md)
- [Workflow and decision log](docs/00-workflow.md)
- [AI/developer handoff](docs/AI_HANDOFF.md)

---

## Roadmap

**Phase 3** connects the UI to the real catalogue: resource list and filters, image endpoint,
week availability, guided booking, cancellation, and admin resource/maintenance management.
