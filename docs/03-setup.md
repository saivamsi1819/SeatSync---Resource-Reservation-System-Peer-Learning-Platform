# Setup

## Prerequisites

| Tool | Version |
|---|---|
| Node.js | 22.x |
| npm | 10.x |
| Docker Desktop | current |
| PostgreSQL | 16 (provided by Docker) |

---

## 1. Start PostgreSQL

From the repository root:

```powershell
docker compose up -d
docker compose ps
```

The container is `seatsync_postgres`, database `seatsync_db`, user `postgres`, password
`postgres`, port `5432`.

> **Docker no longer initialises the schema.** All tables and seed rows are applied by
> `npm run db:setup`, so every laptop runs exactly the same migrations. On a brand-new
> machine, `docker compose up -d` creates an **empty** database — that is expected.
>
> Data lives in the Docker named volume `pgdata`. It survives restarts and
> `docker compose down`, but is deleted by `docker compose down -v`. Personal rows are never
> committed to Git; only migrations and the baseline resource seeds are. See
> [database/README.md](../database/README.md).

---

## 2. Backend

```powershell
cd backend
npm install
npm run env:init      # creates .env with random JWT_SECRET and ADMIN_PASSWORD
notepad .env          # optional: review; the admin password is inside
```

`.env` is gitignored and never committed. `backend/.env.example` contains only placeholders
and is the file teammates see in Git. The initializer prints no secrets — open the file locally
to read the generated admin password (or replace it with your own before `admin:create`).

### v2 database (current)

The v2 schema is built and tested against `seatsync_v2`:

```powershell
$env:DB_NAME = 'seatsync_v2'
npm run db:setup       # create + migrate + seed
npm run db:verify      # 53 constraint assertions
```

Create the single administrator (uses `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`):

```powershell
npm run admin:create
```

Re-running `admin:create` rotates the password and revokes sessions. It refuses to create a
second admin.

To start over at any time (destroys the target database's schema):

```powershell
npm run db:reset
npm run db:seed
```

### Phase 1 auth API

```powershell
npm run test:auth      # 16 auth assertions
npm run dev            # http://localhost:5000
```

Available endpoints: `GET /api/health`, `GET /api/auth/csrf`, `POST /api/auth/register`,
`POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`.

The app currently uses `seatsync_v2`. Cutover to `seatsync_db` happens at the start of Phase 3.

---

## 3. Frontend (Phase 2)

The new UI is in `frontend/src`; the v1 screens were removed from the working tree and remain
available in git history.

```powershell
cd frontend
npm install
npm run dev            # http://localhost:3000
npm run build          # tsc + vite production build
```

Vite proxies `/api` to `http://localhost:5000`. Start the backend first, then open
`http://localhost:3000`.

- Landing: `/`
- Sign in: `/login`
- Register: `/register`
- Protected dashboard: `/app`

---

## 4. Useful commands

| Command | Purpose |
|---|---|
| `npm run db:status` | Which migrations are applied |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:reset` | Drop schema and re-apply everything (dev only) |
| `npm run db:seed` | Re-run idempotent reference data |
| `npm run db:verify` | 53 constraint and trigger assertions |
| `npm run test:auth` | 16 authentication and session assertions |
| `npm run admin:create` | Create/rotate the single admin |
| `npm run dev` | Backend with file watching |

---

## 5. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `ECONNREFUSED 5432` | PostgreSQL not running | `docker compose up -d` |
| `database "…" does not exist` | Not created yet | `npm run db:create` |
| `Migration "…" was modified` | An applied file was edited | Revert it and add a new migration |
| `permission denied for schema public` | Wrong DB user | Use the `postgres` superuser for local dev |
| Port 5432 already in use | Another PostgreSQL instance | Stop it or change `DB_PORT` |
| Docker CLI permission denied | Agent sandbox restriction | Use Node scripts (`db:*`) instead of `docker exec` |

---

## 6. Time and locale

- All timestamps are `TIMESTAMPTZ`.
- Business rules use `Asia/Kolkata`.
- `backend/.env.example` sets `TZ=Asia/Kolkata`.
- The frontend formats every date through `Intl.DateTimeFormat` with `timeZone: 'Asia/Kolkata'`.

Never test weekend rules with the machine's local timezone; always assert in IST.
