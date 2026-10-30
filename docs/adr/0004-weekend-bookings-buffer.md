# ADR 0004 — Weekend bookings with a 15-minute changeover

**Status:** accepted (Phase 0)

## Context

Rooms may only be reserved on Saturdays and Sundays. Consecutive bookings need a 10–15 minute
gap so the next group does not wait for the previous one to pack up. The rule must hold under
concurrent requests, not just in the UI.

## Decision

- Enforce the weekend rule with a `CHECK` using
  `EXTRACT(ISODOW FROM ts AT TIME ZONE 'Asia/Kolkata') IN (6, 7)` on both start and end.
- Enforce non-overlap with a GiST exclusion constraint on

  ```sql
  tstzrange(start_time, end_time + interval '15 minutes', '[)')
  ```

  padded **only at the end**. A booking 10:00–12:00 therefore blocks the room until 12:15.
- The stored reservation still shows 10:00–12:00; the padding exists only in the constraint.
- No endpoint may extend an existing booking.

## Consequences

- A 15-minute gap is exactly enough; 14 minutes is rejected by the database.
- The half-open range means back-to-back 12:15 starts are valid.
- Maintenance checks remain in a trigger/application because an exclusion constraint cannot
  span two tables.
- If the college later wants a different changeover, it is one migration.
