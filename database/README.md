# Database — persistence, seeds, and collaboration

## What lives in Git vs what lives on your laptop

| Item | In Git? | Why |
|---|---|---|
| `database/migrations/*.sql` | **Yes** | The schema is code; every teammate runs the same version |
| `database/seeds/*.sql` | **Yes** | Baseline catalogue (25 rooms/labs, amenities, equipment, skills) |
| Docker volume `pgdata` | No | PostgreSQL data directory is local to each machine |
| Your reservations, users, images | No | Personal/local data must not be committed |
| `backend/.env` | No (gitignored) | Secrets |
| `database/backups/*.dump` | No (gitignored) | May contain personal data |

So: **your friend gets the schema and the baseline resources, not your personal bookings.**
That is intentional and is how real projects work.

---

## First run on a new laptop

```powershell
git clone <repository>
cd SeatSync
docker compose up -d

cd backend
npm install
npm run env:init       # creates .env with generated secrets; open it to read the admin password

npm run db:create      # creates seatsync_db if Docker has not already
npm run db:migrate     # applies 001..010
npm run db:seed        # inserts the 25 reservable resources, amenities, equipment, skills
npm run admin:create   # creates the single admin

npm run db:verify      # optional: 53 constraint assertions
```

You now have the same baseline catalogue as everyone else. From there you can add
reservations and users locally without affecting anyone.

### Why `docker-compose.yml` does not mount SQL files

Older versions mounted `schema.sql` and `seed.sql` into
`docker-entrypoint-initdb.d`. That runs **only when the volume is empty**, so two developers
could end up with different schemas and nobody could tell. The v2 rule is:

> Docker starts an empty PostgreSQL instance. `npm run db:migrate` and `npm run db:seed` are
> the only ways schema and data are created.

---

## Does my data persist?

- **Same laptop, restart Docker/PC:** yes. The named volume `pgdata` keeps everything.
- **`docker compose down`:** yes, the volume remains.
- **`docker compose down -v`:** **no**, the volume is deleted.
- **Friend clones the repo:** gets seed resources only, not your local rows.

To force a clean rebuild at any time:

```powershell
cd backend
npm run db:reset
npm run db:seed
```

---

## Sharing a snapshot with a teammate (optional)

If you need to reproduce a specific state (e.g. for a demo), take a dump:

```powershell
docker exec seatsync_postgres pg_dump -U postgres -d seatsync_db -Fc -f /tmp/seatsync.dump
docker cp seatsync_postgres:/tmp/seatsync.dump ./database/backups/seatsync.dump
```

Restore:

```powershell
docker cp ./database/backups/seatsync.dump seatsync_postgres:/tmp/seatsync.dump
docker exec seatsync_postgres pg_restore -U postgres -d seatsync_db --clean --if-exists /tmp/seatsync.dump
```

**Do not commit dumps.** They can contain student data. If a state should be shared
permanently, put the rows in a seed file instead.

---

## Adding resources permanently

Two ways, for two different purposes:

1. **Local admin UI** — admin adds a room; it exists only in that database.
2. **Shared baseline** — add an idempotent row to `database/seeds/002_resources.sql` and commit.
   Use `ON CONFLICT (code) DO NOTHING` so re-running the seed never overwrites admin edits.

Schema changes always go through a new numbered migration, never by editing an applied file.

---

## Migration workflow for a team

```powershell
git pull
cd backend
npm run db:migrate
```

If the runner says a migration checksum changed, someone edited an applied file. Revert it
and create a new migration instead. The applied list is visible with `npm run db:status`.
