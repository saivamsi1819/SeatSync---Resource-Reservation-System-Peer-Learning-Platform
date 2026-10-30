# Security policy and pre-push review

Last reviewed: **2026-10-30**, before the first public push of the v2 rebuild.

## Reporting

Please report a vulnerability privately to the project maintainer (the repository owner) rather
than opening a public issue with exploit details. Include the affected route, reproduction
steps, and impact.

## Secrets policy

- `backend/.env` is **local only**. It contains the real JWT secret, the generated administrator
  password, and the local database password. It is gitignored and must never be committed.
- `backend/.env.example` is committed and contains placeholders only.
- `npm run env:init` creates `.env` with random values and does not print them.
- No production credentials, API keys, private keys, or tokens belong in source, docs, tests, or
  screenshots.
- The local database uses Docker's development defaults (`postgres` / `postgres`). Change these
  for any non-local deployment.

## Review results

| Check | Result |
|---|---|
| `.env` tracked by Git | **No** — only `.env.example` |
| `.env` present in Git history | **No** |
| Private keys, cloud keys, API tokens in the working tree | **None found** |
| Current source contains demo passwords / universal login | **No** — v1 auth code was removed |
| Current database seed contains demo users | **No** — catalogue data only |
| Dependency audit (`npm audit --omit=dev`) | **0 vulnerabilities** in backend and frontend |
| Frontend type-check | `tsc --noEmit` passes |
| Database checks | 53/53 assertions pass |
| Authentication checks | 16/16 assertions pass |
| Database schema in Git | Migrations and seeds only; no dumps or local rows |

### Historical note

Earlier v1 commits contain two development-only artefacts:

1. a hard-coded JWT **placeholder** in the old `.env.example`, and
2. demo-account passwords used by the removed v1 screens.

Neither is a live credential. The current local JWT secret is randomly generated and has never
been committed, so tokens signed with the old placeholder cannot authenticate against this
codebase. The old v1 auth code and demo seed were removed from the current tree.

If you want a completely clean history rather than a clean tip, rewrite history with
`git filter-repo` **before** the repository becomes public, then rotate every secret that was
ever used with the old values. Do not rewrite history after collaborators have cloned and
branched from it without coordinating.

## Authentication and authorization controls

- bcrypt cost 12; login timing equalized for unknown accounts.
- Access and refresh tokens in `HttpOnly`, `SameSite=Lax` cookies; `Secure` in production.
- Refresh tokens stored as SHA-256 hashes; rotated on every refresh; reuse revokes the session
  family.
- Double-submit CSRF token required on all unsafe methods.
- Server-side role checks; client-side UI hiding is never treated as authorization.
- Parameterized SQL only; central PostgreSQL error mapping.
- Helmet security headers; CORS is same-origin in production unless `CORS_ORIGIN` is configured.
- Upload limits and MIME validation are part of the Phase 3 image endpoint.

## Known gaps before a production deployment

| Gap | Status |
|---|---|
| Login/registration rate limiting | Planned Phase 7 (as requested) |
| Email verification / password reset | Out of scope for the college demo |
| HTTPS / production cookie settings | Set `NODE_ENV=production` behind TLS |
| Strong production database password | Change Docker defaults |
| Dependency and container scanning in CI | Planned Phase 7 |
| Backup and restore drill | Documented in `database/README.md`; automate in Phase 7 |

## Pre-push checklist

```powershell
# 1. Real env file must not be tracked
git ls-files | Select-String '\.env'          # only .env.example should appear
git check-ignore -v backend/.env              # must be ignored

# 2. No obvious secrets in tracked files
#    Run your preferred secret scanner over the staged diff, for example:
#    gitleaks detect --source . --no-git
#    (The scanner, not this document, contains the patterns.)

# 3. Dependencies and code
cd backend;  npm audit --omit=dev;  npm run test:auth;  npm run db:verify
cd ..\frontend; npm audit --omit=dev; npm run build

# 4. Stage and inspect exactly what will be committed
git add -A
git diff --cached --name-only
git diff --cached --stat
git diff --cached --check
```

The current working tree has been reviewed against all of the above. The only local secret file
is the ignored `backend/.env`; it is not staged.
