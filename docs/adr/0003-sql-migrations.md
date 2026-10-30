# ADR 0003 — Hand-written SQL and numbered migrations, no ORM

**Status:** accepted (Phase 0)

## Context

The course assesses relational design, SQL, constraints, transactions, and query plans.
An ORM would hide exactly the material being graded, and would make `EXPLAIN` demonstrations
detached from the code.

## Decision

- Use `pg` with parameterized SQL.
- Every schema change is a numbered, forward-only `.sql` file in `database/migrations/`.
- A small runner records filename, SHA-256 checksum, and timestamp in `schema_migrations`.
- Seeds are separate, idempotent, and re-runnable.
- Transactions are explicit through `withTransaction()`.

## Consequences

- SQL is visible and demonstrable.
- More boilerplate than an ORM; acceptable at this size.
- Migration discipline is mandatory: never edit an applied file.
