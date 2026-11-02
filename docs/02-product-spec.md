# SeatSync — Product Specification (v2)

> Status: **Locked for Phase 0**. Any change after this point must be recorded in
> `docs/00-workflow.md` under "Decision log".
>
> Institution: **Indian Institute of Information Technology Design and Manufacturing (IIITDM) Kurnool**
> Timezone: **Asia/Kolkata (IST, UTC+05:30)** — all dates are stored as `TIMESTAMPTZ` and displayed in IST.

---

## 1. Product summary

SeatSync is the campus reservation and peer-learning platform for IIITDM Kurnool.

- **Students** discover rooms/labs, reserve them for weekend events and workshops, offer or
  attend peer-learning sessions, and borrow lab equipment.
- **One administrator** manages the catalogue, users, maintenance windows, equipment stock,
  bookings, and can inspect the database for demonstration purposes.

The project is graded on **how many DBMS concepts it demonstrates correctly**, so every
feature must be backed by real database behaviour (constraints, transactions, locks, indexes,
views, triggers), not only by application code.

---

## 2. Personas and permissions

| Capability | Student | Admin |
|---|---|---|
| Self-register with college roll number | Yes | No (single seeded account) |
| Browse catalogue, availability, sessions | Yes | Yes |
| Create / cancel own reservation | Yes | Yes (any) |
| View another student's bookings or profile | **No** | Yes |
| Create / edit / deactivate resources | No | Yes |
| Upload resource images | No | Yes |
| Schedule maintenance | No | Yes |
| Add / edit equipment, record loans | No | Yes |
| Open the admin DBMS lab | No | Yes |

**Hard rule:** authorization is enforced server-side on every request. The UI hiding a button
is never treated as security. Students are identified only from the signed session cookie;
a client-supplied `userId` is never trusted.

---

## 3. Authentication

- **Self-registration** is open to students only.
- The email address is derived from the roll number; the user never types a free email:

  ```
  <roll-number>@iiitk.ac.in
  example: 124cs0024@iiitk.ac.in
  ```

- Roll number layout (assumption **A1**, confirm with the department):

  | Position | Meaning |
  |---|---|
  | 1 | Programme: `1` = B.Tech, `2` = M.Tech, `5` = Dual Degree |
  | 2–3 | Admission year (`24` → 2024) |
  | 4–5 | Department: `cs`, `ec`, `me`, `ad` |
  | 6–9 | Roll sequence |

  The format is stored in one place (a database `CHECK` plus an app constant) so correcting
  it is a one-line change.

- Passwords: minimum 10 characters, hashed with **bcrypt cost 12**. Never stored or logged in clear text.
- Session: short-lived access token + rotating refresh token in **httpOnly, SameSite=Lax cookies**.
  No JWT in `localStorage`.
- Login is rate-limited; failed attempts are written to the audit log.
- Admin account: exactly one, created by `npm run admin:create` from environment variables
  (`ADMIN_EMAIL`, `ADMIN_PASSWORD`). There is **no public admin registration route**.
- All previous demo accounts are removed.

---

## 4. Campus resources

### 4.1 Catalogue

Resource data is **provisional** (`data_verified = false`). The admin edits names, floors, and
capacities later; nothing in the code hard-codes a room. Floor and block assignment may be
incomplete — the schema allows `NULL` until confirmed.

| Block | Kind | Code | Name | Capacity (provisional) |
|---|---|---|---|---|
| CS | classroom | `CS-101` | CS Classroom 101 | 60 |
| CS | classroom | `CS-102` | CS Classroom 102 | 60 |
| CS | classroom | `CS-201` | CS Classroom 201 | 60 |
| CS | classroom | `CS-202` | CS Classroom 202 | 60 |
| CS | classroom | `AD-101` | AD Classroom 101 | 60 |
| CS | classroom | `AD-102` | AD Classroom 102 | 60 |
| CS | lab | `CS-LAB-COMP` | Computing Lab | 60 |
| CS | lab | `CS-LAB-SE` | Software Engineering Lab | 40 |
| CS | lab | `CS-LAB-HPC` | High Performance Computing Lab | 30 |
| CS | lab | `CS-LAB-AIDS` | AI & Data Science Lab | 40 |
| EC | classroom | `EC-101` | EC Classroom 101 | 60 |
| EC | classroom | `EC-102` | EC Classroom 102 | 60 |
| EC | classroom | `EC-201` | EC Classroom 201 | 60 |
| EC | classroom | `EC-202` | EC Classroom 202 | 60 |
| EC | lab | `EC-LAB-VLSI` | VLSI Lab | 30 |
| EC | lab | `EC-LAB-DE` | Digital Electronics Lab | 30 |
| ME | classroom | `ME-101` | ME Classroom 101 | 60 |
| ME | classroom | `ME-102` | ME Classroom 102 | 60 |
| ME | classroom | `ME-201` | ME Classroom 201 | 60 |
| ME | classroom | `ME-202` | ME Classroom 202 | 60 |
| ME | lab | `ME-LAB-CAD` | Computer Aided Design Lab | 30 |
| ME | lab | `ME-WORKSHOP` | Mechanical Workshop | 40 |
| Seminar | seminar_hall | `SH-KRISHNA` | Krishna Seminar Hall | 300, min. 151 |
| Seminar | seminar_hall | `SH-THUNGABHADRA` | Thungabhadra Seminar Hall | 150, min. 81 |
| Seminar | seminar_hall | `SH-HUNDRI` | Hundri Seminar Hall | 150, min. 81 |

### 4.2 Seminar-hall occupancy rule

Enforced in the database by a trigger, not only in the UI:

- **Krishna** may be booked only when `expected_attendees > 150`.
- **Thungabhadra** and **Hundri** may be booked only when `expected_attendees > 80`.
- A booking may never exceed the room's `capacity`.

### 4.3 Resource images (BLOB demonstration)

- Images are stored **inside PostgreSQL** as `BYTEA` in `resource_images`, one row per image,
  with at most one primary image per resource.
- This is a deliberate teaching choice: it demonstrates BLOB storage, TOAST, and binary I/O.
  Object storage + URL is the production answer and is discussed in `docs/dbms/07-indexing.md`
  and ADR `0002`.
- Limits: JPEG/PNG/WebP only, maximum 5 MB, MIME type detected server-side from magic bytes
  (not from the file extension). SVG uploads are rejected to avoid stored XSS.
- Images are served by `GET /api/resources/:id/image` with a long cache header; list endpoints
  never select `image_data`.
- Until real photos arrive, the UI renders a generated placeholder based on the room code.

### 4.4 Equipment borrowing

Borrowable stock is a first-class catalogue, not a text field:

| Equipment | Category | Quantity |
|---|---|---|
| Welding machine | mechanical | 2 |
| Screwdriver set | mechanical | 10 |
| Soldering station | electronics | 6 |
| Resistor assortment pack | electronics | 25 |
| Capacitor assortment pack | electronics | 25 |
| Digital multimeter | electronics | 8 |
| Arduino starter kit | electronics | 10 |

A loan decrements `available_quantity` inside a transaction with a row lock; returning it
increments back. A loan can never take stock below zero.

---

## 5. Reservation rules

All rules below are enforced in **both** the API and the database; the database is the final
authority.

1. **Weekend only (IST).** A reservation must start and end on a Saturday or Sunday.
2. **No overlap.** A GiST exclusion constraint on `(resource_id, tstzrange(start, end))`
   rejects overlapping active reservations, even under concurrent requests.
3. **15-minute changeover.** The exclusion range is padded at the end by 15 minutes, so the
   next booking cannot start until 15 minutes after the previous one ends. A gap of exactly
   15 minutes is valid; 14 minutes is rejected.
4. **Purpose is mandatory.** `purpose` ∈ `event`, `workshop`, `club_activity`, `class`, `other`;
   a title and a description (≥ 20 characters) are required.
5. **Expected attendance is mandatory** and must be between 1 and the room capacity.
6. **Duration** must be between 30 minutes and **4 hours** (assumption **A5**).
7. **No extensions.** There is no endpoint to move the end time of an existing booking.
   Organizers must finish on time; overrunning would break the changeover guarantee.
8. **Entry fee disclosure.** `has_entry_fee` is mandatory on every booking. When true, the
   organizer must provide `entry_fee_amount > 0`, a human-readable `entry_fee_details`
   describing the fee, and a `fee_basis` (`per_person` or `per_team`). Credit-bearing events
   must always provide a fee note, even when the note is "No entry fee".

### 5.1 Team participation and paid registrations

- An event is either `individual` or `team` (`reservations.participation_mode`).
- Team events declare a `max_team_size` (2–20). A registration declares `team_name` and
  `team_size`, and adds every member (leader included) to `registration_members`. Every member
  is identified by roll number; a teammate may be invited **before they create a SeatSync
  account** (name + roll number). If the account already exists it is linked immediately;
  otherwise `user_id` stays `NULL` and is filled automatically when that student registers.
  A team cannot exceed its declared size or include more than one leader.
- The price is computed **server-side** from the reservation and the team size; the client
  never sends an authoritative amount. The computed amount is snapshotted on the registration
  in paise, so later fee changes do not silently re-price existing registrations.
- Registration capacity is enforced against the room capacity with the reservation row locked,
  so two teams cannot claim the last seats concurrently.

### 5.2 Entry-fee transactions (secure, all-or-nothing)

- Every payment is a row in `fee_transactions` with `amount_paise`, `currency = INR`, a unique
  `idempotency_key`, a provider reference, and a state machine:
  `initiated → succeeded | failed`. A registration can have at most one successful charge and
  one successful refund (partial unique indexes).
- A charge or refund is only valid if it matches the registration's snapshotted amount; a
  refund must reference the successful parent charge and cannot exceed it.
- A transaction, the registration status change, and the event log entry happen in one
  database transaction: a successful charge confirms the registration; a failed charge cancels
  it and releases the seat; a successful refund marks it refunded and releases the seat.
- Every state change is appended to `fee_transaction_events` by a trigger. That table is
  append-only: updates are refused, and deletes are only possible through
  `purge_fee_events_older_than(days)`, which refuses any value below **7 days**. Logs are
  therefore retained for at least one week.
- The provider is a sandbox in this phase. The ledger and API are shaped so a real gateway
  (Razorpay/Stripe-style signed webhook) can be added without changing the schema — the
  webhook handler only transitions `initiated → succeeded | failed` with an idempotency key.
- Idempotency keys are unique at the database level, so a retried request cannot double-charge.
9. **Statuses:** `pending` → `confirmed` | `cancelled`; `confirmed` → `cancelled` | `completed`.
   Only `pending` and `confirmed` participate in the exclusion constraint.
10. **Maintenance wins.** A booking overlapping a maintenance window is rejected with `409`.
11. **Past bookings** cannot be created; cancellation is allowed until the start time.
12. Students may cancel only their own bookings. Admin may cancel any booking and must give a reason
    (recorded in the audit log).

---

## 6. Unified events and peer study

- A student who books a room, lab, workshop, or hall can publish that confirmed booking as a campus event. Other students register for it; the organiser sees the live registered count. Registration capacity is transactionally enforced against the booked room capacity.
- Peer-learning events are intentionally small and always meet in the **library**. They have a published IST start/end time and up to **four** learner places; registration is immediate and strictly first-come-first-served.
- Anyone teaching more than four learners must book a classroom/lab and publish it as a campus event; it is not a library peer-learning event.
- Hosts may cancel their own library learning events. A registered learner may unregister; the
  released place is immediately available to the next learner who registers. Event registrants
  may likewise unregister, while room-booking cancellation remains available to the organiser.

---

## 7. Admin DBMS lab (replaces the public evaluation tab)

- Route: `/admin/lab`, visible only to the admin.
- Read-only: table inventory, row counts, index list, constraint list, `EXPLAIN ANALYZE`
  output, audit log explorer, and the four concurrency demonstrations.
- It is a demonstration tool for the teaching assistant, not a product feature. Nothing in
  the student experience links to it.
- All long-form DBMS explanations live in `docs/dbms/` and `docs/theory/`, **not** in the web UI.

---

## 8. Information architecture (student)

```
Landing (/)
  └── explains the product, CTA: Sign in / Register
Login (/login) ──► role-aware redirect
Register (/register)
App shell (/app)
  ├── Home            "What do you want to do?" — Book a room · Find a session · Borrow equipment
  ├── Rooms           catalogue + filters + week availability
  ├── New booking     guided 4-step flow
  ├── My bookings     upcoming / past / cancelled, cancel action
  ├── Learn           listings, my requests, sessions
  ├── Equipment       catalogue, borrow, my loans
  └── Profile
Admin shell (/admin)
  ├── Overview        live counts + utilization
  ├── Resources       CRUD, images, verification flag
  ├── Bookings        all bookings, cancel with reason
  ├── Maintenance
  ├── Equipment
  ├── Users
  └── Lab             DBMS demonstrations
```

The first screen after login answers one question: **"What do you want to do?"** No user
should need to read documentation to make a booking.

---

## 9. Non-functional requirements

- **Timezone:** every timestamp rendered with `Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata' })`.
  The database stores `TIMESTAMPTZ`; no naive local timestamps.
- **Security:** httpOnly cookies, CSRF protection for state-changing requests, bcrypt, login
  rate limiting (Phase 7), parameterized SQL only, strict input validation (`zod`), upload
  limits, no stack traces in production.
- **Data isolation:** students can only read/write their own reservations, loans, requests,
  and profile. Admin routes are role-gated and audited.
- **Accessibility:** keyboard navigation, visible focus rings, WCAG AA contrast, labelled inputs,
  and semantic headings.
- **Responsiveness:** usable from 360 px to 1440 px; tables become cards on mobile.
- **Performance:** catalogue queries under 50 ms on seed data; no N+1 queries; paginated lists.
- **Observability:** structured request logs; every state change writes an audit row.

---

## 10. Out of scope (for now)

- Email verification, password reset by email, OAuth/SSO.
- A live payment gateway. The ledger uses a sandbox provider; real money is never moved.
- Real-time updates/websockets.
- Mobile apps.
- Multi-campus / multi-tenant support.

---

## 11. Open assumptions (confirm or correct)

| ID | Assumption | Impact if wrong |
|---|---|---|
| **A1** | Programme digits: 1 = B.Tech, 2 = M.Tech, 5 = Dual Degree | Registration validation and profile label |
| **A2** | Admin login is `admin@iiitk.ac.in` (configurable by env) | Seed script only |
| **A3** | Room capacities are provisional placeholders | Seed data; admin edits later |
| **A4** | Any entry fee requires `entry_fee_details`; team events require team name, size, and member roll numbers (accounts optional at invitation time) | One check + UI copy |
| **A5** | Maximum booking duration is **4 hours** | One `CHECK` constraint |
| **A6** | Equipment borrowing is in scope as its own module | Phase 4 scope |
| **A7** | Payments use a sandbox provider; the ledger, idempotency, refunds, and retention are real | Phase 4 API scope |

Corrections are cheap now and expensive after Phase 4. Everything above is isolated so a
single edit fixes it.
