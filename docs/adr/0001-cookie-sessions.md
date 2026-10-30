# ADR 0001 — Cookie-based sessions instead of localStorage JWT

**Status:** accepted (Phase 0)

## Context

v1 stores a JWT in `localStorage`. Any XSS on the page can read it, and the token cannot be
revoked. The app also accepts a universal demo password.

## Decision

- Access token: JWT, 15-minute lifetime, delivered in an `HttpOnly`, `SameSite=Lax` cookie
  (`Secure` in production).
- Refresh token: opaque random value, stored **hashed** in `user_sessions`, 7-day lifetime,
  rotated on every refresh, revoked on logout.
- CSRF: double-submit cookie token required on state-changing requests.
- No token is ever exposed to JavaScript.

## Consequences

- Logout becomes real (server-side revocation).
- A stolen access token expires quickly.
- More code: refresh endpoint, rotation, CSRF, cookie parsing.
- For local development over HTTP, `Secure` is disabled by `NODE_ENV`.
