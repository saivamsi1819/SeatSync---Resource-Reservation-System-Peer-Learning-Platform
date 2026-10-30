# ADR 0002 — Store resource images in PostgreSQL as BYTEA

**Status:** accepted (Phase 0)

## Context

The project must demonstrate large-object handling (BLOB/CLOB). The obvious production
approach is object storage plus a URL, but that hides the database concept. The images are
small, few, and read rarely compared with JSON payloads.

## Decision

- Store bytes in `resource_images.image_data BYTEA`, one row per image.
- Keep images in a **separate table** so catalogue queries never touch the bytes.
- Enforce 5 MB and JPEG/PNG/WebP only; sniff MIME server-side; reject SVG (stored XSS risk).
- Serve through `GET /api/resources/:id/image` with `Cache-Control: public, max-age=86400`.
- Maximum one primary image per resource via a partial unique index.
- Text descriptions use `TEXT` (PostgreSQL's CLOB equivalent), documented as such.

## Consequences

- Demonstrates BLOB, TOAST, binary I/O, and backup implications.
- Database backups grow with images; fine at campus scale.
- The API must stream bytes; list endpoints must never select `image_data`.
- Production migration path: move to S3 and keep `image_id`/URL metadata, unchanged API surface.
