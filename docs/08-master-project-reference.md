# SeatSync Master Project Reference & Database Architecture Guide

> **Single Source of Truth** for project evolution, complete relational schemas, Entity-Relationship (ER) modeling specifications, and formal normalization dependency diagrams for academic evaluation and project reports.

---

# Table of Contents
1. [Project Evolution & Complete Changelog (Phases 0–7)](#part-1-project-evolution--complete-changelog-phases-07)
2. [Database Schema & Attribute Dictionary](#part-2-database-schema--attribute-dictionary)
3. [Relationship Sets & ER-Modeling Guide](#part-3-relationship-sets--er-modeling-guide)
4. [Functional Dependencies & Normalization Proofs](#part-4-functional-dependencies--normalization-proofs)
5. [Visual Dependency Diagrams for Report Drawing](#part-5-visual-dependency-diagrams-for-report-drawing)
6. [Database Invariants, Triggers & Constraint Catalog](#part-6-database-invariants-triggers--constraint-catalog)

---

# Part 1: Project Evolution & Complete Changelog (Phases 0–7)

SeatSync was developed in eight sequential, forward-only engineering phases. Below is the comprehensive log of architectural transformations:

```
[Phase 0: DB Foundation] ──► [Phase 1: Auth & API] ──► [Phase 2: Design System]
           │
           ▼
[Phase 3: Campus Catalogue] ──► [Phase 4: Peer Learning & Loans] ──► [Phase 5: Admin & Lab]
           │
           ▼
[Phase 6: DBMS Docs & Viva] ──► [Phase 7: Hardening & Master Reference]
```

### Phase 0 — Specification & Database Foundation
* **Objective:** Establish physical database foundation, schema migrations, and relational constraints.
* **Key Changes:**
  * Created migrations `001` through `012` using pure PostgreSQL 16 DDL (no ORM).
  * Activated `btree_gist` extension for generalized range exclusion indexing.
  * Established seeds for 25 IIITDM Kurnool campus resources, 11 amenities, 7 equipment items, and 8 skills.
  * Authored automated 53-assertion verification harness (`backend/scripts/verify-schema.js`).

### Phase 1 — Backend Architecture & Authentication
* **Objective:** Server-side identity, session security, and database connection pooling.
* **Key Changes:**
  * Centralized connection pool in `backend/src/config/db.js` with `withTransaction()` ACID wrapper.
  * Dual-cookie authentication: httpOnly `access_token` (short-lived 15m) and `refresh_token` (rotational 7d).
  * Session-theft detection: refresh token reuse immediately revokes the entire session family.
  * Double-submit CSRF protection (`x-csrf-token` header validated against signed cookie).
  * Enforced single administrator account constraint (`users_single_admin`).

### Phase 2 — Design System & Institutional UI Shell
* **Objective:** Clean, non-AI institutional visual system.
* **Key Changes:**
  * Hand-authored CSS design system (`frontend/src/index.css`) with warm paper, ink, forest green, and clay tokens.
  * Editorial typography pairing (Fraunces display serif + Inter body sans-serif).
  * Responsive layouts (fluid from 360px mobile to 1440px desktop workstations).
  * Eliminated all hard-coded colors, marketing superlatives, and artificial gradients.

### Phase 3 — Campus Catalogue & Booking Flow
* **Objective:** Facility reservation system with conflict prevention.
* **Key Changes:**
  * Migration `013_name_parts.sql`: Decomposed `full_name` into `first_name`, `middle_name`, and `last_name`.
  * Cut over from scratch database to `seatsync_db`.
  * Implemented weekend-only scheduling rules and 4-hour max duration CHECK constraints.
  * GiST temporal exclusion index (`no_overlapping_reservations`) with 15-minute cleaning buffer.
  * Minimum occupancy triggers for Krishna (>150) and Thungabhadra/Hundri (>80) seminar complexes.

### Phase 4 — Peer Study, Equipment Loans & Event Registrations
* **Objective:** Library peer learning, hardware borrowing, and campus event ledgers.
* **Key Changes:**
  * Migration `014_unified_events_learning.sql` & `015_library_learning_registration.sql`.
  * Library peer-learning sessions: FCFS direct seat registration locked at physical capacity of 4.
  * Equipment inventory management: transactional stock checkouts and check-ins preventing negative inventory.
  * Full-text search (FTS) inverted indexing via GIN on generated `tsvector` columns.

### Phase 5 — Administrator Portal & Live DBMS Diagnostics Lab
* **Objective:** Operational management and academic evaluation workbench.
* **Key Changes:**
  * Admin Portal under `/admin/*`: Overview KPIs, facility management, booking cancellations with audit reasons, maintenance scheduling, and user management.
  * Admin DBMS Lab (`/admin/lab`): Live PostgreSQL internal catalog queries (`pg_class`, `pg_index`, `pg_constraint`), real-time `EXPLAIN ANALYZE` query runner, trigger registry, and JSONB audit trail explorer.
  * Route security: Strict `requireRole('admin')` server middleware and `<RequireAdmin>` React route guard.

### Phase 6 — DBMS Documentation & Viva Evaluation Suite
* **Objective:** Complete academic documentation package and interactive evaluation UI.
* **Key Changes:**
  * Created 10-minute presentation walkthrough (`docs/06-demo-script.md`) and viva questions guide (`docs/07-viva-questions.md`).
  * Created theoretical foundation package (`docs/theory/01`–`04`).
  * Created technical database package (`docs/dbms/01`–`06`).
  * Built interactive Tab 7 **"Documentation & Viva"** in the Admin DBMS Lab (`AdminLabPage.tsx`) featuring searchable viva accordions, interactive demo script checkboxes, schema dictionary, and BCNF proofs without native popups.

### Phase 7 — Production Hardening & CI Pipeline
* **Objective:** Platform defense-in-depth, security headers, rate limiting, and master documentation.
* **Key Changes:**
  * Built custom sliding-window rate limiter (`backend/src/middleware/rateLimit.js`).
  * Secured `/api/auth/login` and `/api/auth/register` with strict 15 req/min burst limits to stop brute-force attacks.
  * Enhanced `helmet` security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, suppression of `X-Powered-By`).
  * Configured GitHub Actions CI pipeline (`.github/workflows/ci.yml`).
  * Added automated hardening test suite (`backend/tests/test-hardening.js`).
  * Published this Master Project Reference & ER-Modeling specification (`docs/08-master-project-reference.md`).

---

# Part 2: Database Schema & Attribute Dictionary

SeatSync consists of **20 relational tables** in PostgreSQL 16. Every table, column, data type, and structural constraint is cataloged below:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        CORE RELATIONAL CATALOG                         │
├──────────────────────────┬───────────────────────┬─────────────────────┤
│ 1. users                 │ 8. reservations       │ 15. event_registrations
│ 2. user_sessions         │ 9. maintenance_windows│ 16. registration_members
│ 3. blocks                │ 10. equipment         │ 17. fee_transactions│
│ 4. amenities             │ 11. equipment_loans   │ 18. fee_tx_events   │
│ 5. resources             │ 12. skills            │ 19. audit_logs      │
│ 6. resource_images       │ 13. learning_listings │ 20. notifications   │
│ 7. resource_amenities    │ 14. learning_requests │                     │
└──────────────────────────┴───────────────────────┴─────────────────────┘
```

---

### 1. `users` (Actor Accounts)
* **Description:** Campus identity table storing students and administrators.
* **Attributes:**
  - `user_id` `BIGINT GENERATED ALWAYS AS IDENTITY` (PK)
  - `email` `VARCHAR(255) NOT NULL UNIQUE` (Candidate Key 2)
  - `password_hash` `VARCHAR(255) NOT NULL`
  - `role` `user_role NOT NULL DEFAULT 'student'` (CHECK: `role IN ('student', 'admin')`)
  - `full_name` `VARCHAR(100) NOT NULL`
  - `first_name` `VARCHAR(50) NOT NULL`
  - `middle_name` `VARCHAR(50)`
  - `last_name` `VARCHAR(50) NOT NULL`
  - `roll_number` `VARCHAR(20) UNIQUE` (Candidate Key 3 for students; NULL for admin)
  - `department` `VARCHAR(10) GENERATED ALWAYS AS (CASE WHEN roll_number ~* '^[0-9]{3}[a-z]{2}[0-9]{4}$' THEN substring(roll_number from 4 for 2) ELSE NULL END) STORED`
  - `admission_year` `INTEGER GENERATED ALWAYS AS (CASE WHEN roll_number ~* '^[0-9]{3}[a-z]{2}[0-9]{4}$' THEN 2000 + substring(roll_number from 2 for 2)::integer ELSE NULL END) STORED`
  - `program_code` `VARCHAR(5) GENERATED ALWAYS AS (CASE WHEN roll_number ~* '^[0-9]{3}[a-z]{2}[0-9]{4}$' THEN substring(roll_number from 1 for 1) ELSE NULL END) STORED`
  - `is_active` `BOOLEAN NOT NULL DEFAULT true`
  - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - `updated_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key:** `user_id`
  - **Candidate Keys:** `{user_id}`, `{email}`, `{roll_number}` (partial)
  - **Super Keys:** Any superset of candidate keys (e.g. `{user_id, full_name}`)
* **Entity Type:** Strong Entity

---

### 2. `user_sessions` (Revocable Authentication Sessions)
* **Description:** Hashed refresh token sessions.
* **Attributes:**
  - `session_id` `BIGINT GENERATED ALWAYS AS IDENTITY` (PK)
  - `user_id` `BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE` (FK)
  - `refresh_token_hash` `VARCHAR(64) NOT NULL UNIQUE`
  - `user_agent` `TEXT`
  - `ip_address` `INET`
  - `expires_at` `TIMESTAMPTZ NOT NULL`
  - `revoked_at` `TIMESTAMPTZ`
  - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key:** `session_id`
  - **Candidate Keys:** `{session_id}`, `{refresh_token_hash}`
  - **Foreign Key:** `user_id -> users(user_id)` (ON DELETE CASCADE)
* **Entity Type:** Weak Entity (dependent on `users`)

---

### 3. `blocks` (Campus Buildings)
* **Description:** Academic and administrative building blocks.
* **Attributes:**
  - `code` `VARCHAR(10) PRIMARY KEY` (PK, e.g. 'AD', 'CS', 'EC', 'ME')
  - `name` `VARCHAR(100) NOT NULL`
  - `floors_count` `INTEGER NOT NULL CHECK (floors_count >= 1)`
  - `description` `TEXT`
* **Keys:**
  - **Primary Key:** `code`
* **Entity Type:** Strong Entity

---

### 4. `amenities` (Facility Feature Taxonomy)
* **Description:** Standard catalogue of campus equipment and features.
* **Attributes:**
  - `amenity_id` `SERIAL PRIMARY KEY` (PK)
  - `name` `VARCHAR(100) NOT NULL UNIQUE` (Candidate Key 2)
  - `icon_name` `VARCHAR(50)`
  - `description` `TEXT`
* **Keys:**
  - **Primary Key:** `amenity_id`
  - **Candidate Key:** `{name}`
* **Entity Type:** Strong Entity

---

### 5. `resources` (Campus Rooms and Labs)
* **Description:** Physical venues eligible for reservation.
* **Attributes:**
  - `resource_id` `SERIAL PRIMARY KEY` (PK)
  - `code` `VARCHAR(20) NOT NULL UNIQUE` (Candidate Key 2, e.g. 'AD-101', 'SH-KRISHNA')
  - `name` `VARCHAR(100) NOT NULL`
  - `block_code` `VARCHAR(10) REFERENCES blocks(code) ON DELETE SET NULL` (FK)
  - `floor` `INTEGER CHECK (floor >= 0)`
  - `kind` `resource_kind NOT NULL` ('classroom', 'lab', 'workshop', 'seminar_hall')
  - `capacity` `INTEGER NOT NULL CHECK (capacity > 0)`
  - `min_occupancy` `INTEGER CHECK (min_occupancy >= 0 AND min_occupancy <= capacity)`
  - `is_active` `BOOLEAN NOT NULL DEFAULT true`
  - `data_verified` `BOOLEAN NOT NULL DEFAULT false`
  - `description` `TEXT NOT NULL`
  - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - `updated_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key:** `resource_id`
  - **Candidate Key:** `{code}`
  - **Foreign Key:** `block_code -> blocks(code)` (ON DELETE SET NULL)
* **Entity Type:** Strong Entity

---

### 6. `resource_images` (BLOB Storage for Facility Photos)
* **Description:** High-resolution binary images stored as BYTEA with TOAST support.
* **Attributes:**
  - `image_id` `SERIAL PRIMARY KEY` (PK)
  - `resource_id` `INTEGER NOT NULL REFERENCES resources(resource_id) ON DELETE CASCADE` (FK)
  - `image_data` `BYTEA NOT NULL`
  - `mime_type` `VARCHAR(50) NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp'))`
  - `byte_size` `INTEGER GENERATED ALWAYS AS (octet_length(image_data)) STORED CHECK (byte_size <= 5242880)`
  - `is_primary` `BOOLEAN NOT NULL DEFAULT false`
  - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key:** `image_id`
  - **Partial Unique Index:** `(resource_id) WHERE is_primary = true` (At most one primary photo per venue)
  - **Foreign Key:** `resource_id -> resources(resource_id)` (ON DELETE CASCADE)
* **Entity Type:** Weak Entity (dependent on `resources`)

---

### 7. `resource_amenities` (Junction Table: Facilities ↔ Amenities)
* **Description:** Pure Many-to-Many ($M:N$) junction table.
* **Attributes:**
  - `resource_id` `INTEGER NOT NULL REFERENCES resources(resource_id) ON DELETE CASCADE` (PK, FK)
  - `amenity_id` `INTEGER NOT NULL REFERENCES amenities(amenity_id) ON DELETE CASCADE` (PK, FK)
  - `assigned_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key (Composite):** `(resource_id, amenity_id)`
  - **Foreign Keys:** `resource_id -> resources`, `amenity_id -> amenities` (Both ON DELETE CASCADE)
* **Entity Type:** Associative Entity / Junction Table

---

### 8. `reservations` (Facility Bookings & Campus Events)
* **Description:** Temporal bookings for rooms, labs, and seminar halls.
* **Attributes:**
  - `reservation_id` `BIGINT GENERATED ALWAYS AS IDENTITY` (PK)
  - `resource_id` `INTEGER NOT NULL REFERENCES resources(resource_id) ON DELETE RESTRICT` (FK)
  - `user_id` `BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT` (FK)
  - `title` `VARCHAR(150) NOT NULL`
  - `description` `TEXT NOT NULL`
  - `purpose` `reservation_purpose NOT NULL` ('club', 'academic', 'workshop', 'competition', 'seminar', 'exam', 'peer_study', 'other')
  - `expected_attendees` `INTEGER NOT NULL CHECK (expected_attendees > 0)`
  - `start_time` `TIMESTAMPTZ NOT NULL`
  - `end_time` `TIMESTAMPTZ NOT NULL`
  - `buffer_end` `TIMESTAMPTZ NOT NULL` (Derived by trigger: `end_time + 15 minutes`)
  - `status` `reservation_status NOT NULL DEFAULT 'confirmed'` ('pending', 'confirmed', 'cancelled', 'completed')
  - `cancellation_reason` `TEXT` (Mandatory if `status = 'cancelled'`)
  - `cancelled_by` `BIGINT REFERENCES users(user_id)`
  - `cancelled_at` `TIMESTAMPTZ`
  - `is_public_event` `BOOLEAN NOT NULL DEFAULT false`
  - `has_entry_fee` `BOOLEAN NOT NULL DEFAULT false`
  - `entry_fee_amount` `NUMERIC(10,2)`
  - `entry_fee_details` `TEXT`
  - `participation_mode` `participation_mode NOT NULL DEFAULT 'individual'` ('individual', 'team')
  - `max_team_size` `INTEGER NOT NULL DEFAULT 1`
  - `fee_basis` `fee_basis NOT NULL DEFAULT 'per_person'` ('per_person', 'per_team')
  - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - `updated_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key:** `reservation_id`
  - **Foreign Keys:** `resource_id -> resources` (RESTRICT), `user_id -> users` (RESTRICT)
* **Exclusion Constraint:** `(resource_id WITH =, tstzrange(start_time, buffer_end) WITH &&) WHERE status IN ('confirmed', 'pending')`
* **Entity Type:** Transactional Ledger / Strong Transaction Entity

---

### 9. `maintenance_windows` (Facility Maintenance)
* **Description:** Out-of-service periods blocking bookings.
* **Attributes:**
  - `maintenance_id` `SERIAL PRIMARY KEY` (PK)
  - `resource_id` `INTEGER NOT NULL REFERENCES resources(resource_id) ON DELETE CASCADE` (FK)
  - `start_time` `TIMESTAMPTZ NOT NULL`
  - `end_time` `TIMESTAMPTZ NOT NULL CHECK (end_time > start_time)`
  - `reason` `TEXT NOT NULL`
  - `created_by` `BIGINT REFERENCES users(user_id)`
  - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key:** `maintenance_id`
  - **Foreign Key:** `resource_id -> resources` (CASCADE)
* **Exclusion Constraint:** `(resource_id WITH =, tstzrange(start_time, end_time) WITH &&)`
* **Entity Type:** Dependent Entity

---

### 10. `equipment` (Borrowable Laboratory Hardware)
* **Description:** Physical laboratory devices and tools.
* **Attributes:**
  - `equipment_id` `SERIAL PRIMARY KEY` (PK)
  - `code` `VARCHAR(20) NOT NULL UNIQUE` (Candidate Key 2)
  - `name` `VARCHAR(100) NOT NULL`
  - `category` `VARCHAR(50) NOT NULL` ('electronics', 'computing', 'mechanical', 'iot', 'optics')
  - `total_quantity` `INTEGER NOT NULL CHECK (total_quantity >= 0)`
  - `available_quantity` `INTEGER NOT NULL CHECK (available_quantity >= 0 AND available_quantity <= total_quantity)`
  - `is_active` `BOOLEAN NOT NULL DEFAULT true`
  - `description` `TEXT`
* **Keys:**
  - **Primary Key:** `equipment_id`
  - **Candidate Key:** `{code}`
* **Entity Type:** Strong Entity

---

### 11. `equipment_loans` (Hardware Borrowing Ledger)
* **Description:** Active and historical equipment checkouts.
* **Attributes:**
  - `loan_id` `BIGINT GENERATED ALWAYS AS IDENTITY` (PK)
  - `equipment_id` `INTEGER NOT NULL REFERENCES equipment(equipment_id) ON DELETE RESTRICT` (FK)
  - `user_id` `BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT` (FK)
  - `quantity` `INTEGER NOT NULL CHECK (quantity > 0)`
  - `status` `loan_status NOT NULL DEFAULT 'active'` ('active', 'returned', 'overdue', 'lost')
  - `borrowed_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - `due_at` `TIMESTAMPTZ NOT NULL CHECK (due_at > borrowed_at)`
  - `returned_at` `TIMESTAMPTZ`
  - `notes` `TEXT`
* **Keys:**
  - **Primary Key:** `loan_id`
  - **Foreign Keys:** `equipment_id -> equipment` (RESTRICT), `user_id -> users` (RESTRICT)
* **Entity Type:** Transactional Ledger

---

### 12. `skills` (Peer Learning Taxonomy)
* **Description:** Academic and engineering topics.
* **Attributes:**
  - `skill_id` `SERIAL PRIMARY KEY` (PK)
  - `name` `VARCHAR(100) NOT NULL UNIQUE` (Candidate Key 2)
  - `category` `VARCHAR(50) NOT NULL`
  - `description` `TEXT`
* **Keys:**
  - **Primary Key:** `skill_id`
  - **Candidate Key:** `{name}`
* **Entity Type:** Strong Entity

---

### 13. `learning_listings` (Peer Learning & Study Group Listings)
* **Description:** Library peer-study sessions published by students.
* **Attributes:**
  - `listing_id` `BIGINT GENERATED ALWAYS AS IDENTITY` (PK)
  - `teacher_id` `BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE` (FK)
  - `skill_id` `INTEGER NOT NULL REFERENCES skills(skill_id) ON DELETE RESTRICT` (FK)
  - `reservation_id` `BIGINT REFERENCES reservations(reservation_id) ON DELETE SET NULL` (FK)
  - `title` `VARCHAR(150) NOT NULL`
  - `description` `TEXT NOT NULL`
  - `start_time` `TIMESTAMPTZ NOT NULL`
  - `end_time` `TIMESTAMPTZ NOT NULL CHECK (end_time > start_time)`
  - `capacity` `INTEGER NOT NULL DEFAULT 4 CHECK (capacity BETWEEN 1 AND 4)`
  - `registered_count` `INTEGER NOT NULL DEFAULT 0 CHECK (registered_count >= 0 AND registered_count <= capacity)`
  - `status` `VARCHAR(20) NOT NULL DEFAULT 'open'` ('open', 'completed', 'cancelled')
  - `search_vector` `tsvector GENERATED ALWAYS AS (to_tsvector('english', title || ' ' || description)) STORED`
* **Keys:**
  - **Primary Key:** `listing_id`
  - **Foreign Keys:** `teacher_id -> users` (CASCADE), `skill_id -> skills` (RESTRICT), `reservation_id -> reservations` (SET NULL)
* **Index:** `listings_search_idx USING gin(search_vector)`
* **Entity Type:** Weak / Dependent Entity

---

### 14. `learning_requests` (Peer Study Learner Registrations)
* **Description:** Junction linking students attending peer study sessions.
* **Attributes:**
  - `request_id` `BIGINT GENERATED ALWAYS AS IDENTITY` (PK)
  - `listing_id` `BIGINT NOT NULL REFERENCES learning_listings(listing_id) ON DELETE CASCADE` (FK)
  - `learner_id` `BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE` (FK)
  - `status` `VARCHAR(20) NOT NULL DEFAULT 'registered'` ('registered', 'attended', 'cancelled')
  - `registered_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key:** `request_id`
  - **Candidate Key (Composite):** `{listing_id, learner_id}`
  - **Foreign Keys:** `listing_id -> learning_listings`, `learner_id -> users` (Both ON DELETE CASCADE)
* **Entity Type:** Associative Entity / Junction Table

---

### 15. `event_registrations` (Campus Event Enrollment Records)
* **Description:** Seat allocations for workshops, competitions, and seminars.
* **Attributes:**
  - `registration_id` `BIGINT GENERATED ALWAYS AS IDENTITY` (PK)
  - `reservation_id` `BIGINT NOT NULL REFERENCES reservations(reservation_id) ON DELETE RESTRICT` (FK)
  - `leader_user_id` `BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT` (FK)
  - `participation_mode` `participation_mode NOT NULL` ('individual', 'team')
  - `team_name` `VARCHAR(100)`
  - `team_size` `INTEGER NOT NULL DEFAULT 1 CHECK (team_size >= 1)`
  - `amount_paise` `BIGINT NOT NULL DEFAULT 0 CHECK (amount_paise >= 0)`
  - `status` `registration_status NOT NULL DEFAULT 'pending_payment'` ('pending_payment', 'confirmed', 'cancelled', 'refunded')
  - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - `updated_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key:** `registration_id`
  - **Candidate Key (Composite):** `{reservation_id, leader_user_id}`
  - **Foreign Keys:** `reservation_id -> reservations` (RESTRICT), `leader_user_id -> users` (RESTRICT)
* **Entity Type:** Weak Entity / Dependent Ledger

---

### 16. `registration_members` (Team Event Roster)
* **Description:** Team member roster supporting deferred account linking by roll number.
* **Attributes:**
  - `registration_id` `BIGINT NOT NULL REFERENCES event_registrations(registration_id) ON DELETE CASCADE` (PK, FK)
  - `user_id` `BIGINT REFERENCES users(user_id) ON DELETE SET NULL` (FK, Nullable if pending)
  - `roll_number` `VARCHAR(20) NOT NULL` (PK)
  - `member_name` `VARCHAR(100)`
  - `is_leader` `BOOLEAN NOT NULL DEFAULT false`
  - `added_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key (Composite):** `(registration_id, roll_number)`
  - **Unique Index:** `(registration_id) WHERE is_leader = true` (Strictly one leader per team)
  - **Foreign Keys:** `registration_id -> event_registrations` (CASCADE), `user_id -> users` (SET NULL)
* **Entity Type:** Associative Entity

---

### 17. `fee_transactions` (Financial Ledger)
* **Description:** Monetary transaction ledger recording charges and refunds in paise.
* **Attributes:**
  - `transaction_id` `BIGINT GENERATED ALWAYS AS IDENTITY` (PK)
  - `registration_id` `BIGINT NOT NULL REFERENCES event_registrations(registration_id) ON DELETE RESTRICT` (FK)
  - `payer_user_id` `BIGINT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT` (FK)
  - `kind` `fee_transaction_kind NOT NULL DEFAULT 'charge'` ('charge', 'refund')
  - `amount_paise` `BIGINT NOT NULL CHECK (amount_paise > 0)`
  - `currency` `CHAR(3) NOT NULL DEFAULT 'INR'`
  - `status` `fee_transaction_status NOT NULL DEFAULT 'initiated'` ('initiated', 'succeeded', 'failed')
  - `idempotency_key` `VARCHAR(100) NOT NULL UNIQUE` (Candidate Key 2)
  - `provider` `VARCHAR(40) NOT NULL DEFAULT 'sandbox'`
  - `provider_reference` `VARCHAR(120)`
  - `parent_transaction_id` `BIGINT REFERENCES fee_transactions(transaction_id)` (FK)
  - `failure_reason` `TEXT`
  - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
  - `settled_at` `TIMESTAMPTZ`
* **Keys:**
  - **Primary Key:** `transaction_id`
  - **Candidate Key:** `{idempotency_key}`
  - **Partial Unique Index:** `(registration_id, kind) WHERE status = 'succeeded'` (At most 1 charge, 1 refund)
  - **Foreign Keys:** `registration_id -> event_registrations` (RESTRICT), `payer_user_id -> users` (RESTRICT), `parent_transaction_id -> fee_transactions`
* **Entity Type:** Transactional Ledger

---

### 18. `fee_transaction_events` (Append-Only Financial Audit)
* **Description:** Immutable transition history for fee payments.
* **Attributes:**
  - `event_id` `BIGINT GENERATED ALWAYS AS IDENTITY` (PK)
  - `transaction_id` `BIGINT NOT NULL REFERENCES fee_transactions(transaction_id) ON DELETE CASCADE` (FK)
  - `event_type` `VARCHAR(40) NOT NULL` ('initiated', 'succeeded', 'failed')
  - `details` `JSONB NOT NULL DEFAULT '{}'`
  - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key:** `event_id`
  - **Foreign Key:** `transaction_id -> fee_transactions(transaction_id)` (ON DELETE CASCADE)
* **Entity Type:** Append-Only Event Stream

---

### 19. `audit_logs` (Security and System Audit Trail)
* **Description:** Append-only log recording actor operations with differential JSONB state.
* **Attributes:**
  - `log_id` `BIGINT GENERATED ALWAYS AS IDENTITY` (PK)
  - `actor_user_id` `BIGINT REFERENCES users(user_id) ON DELETE SET NULL` (FK)
  - `entity_type` `VARCHAR(50) NOT NULL` ('reservation', 'user', 'equipment_loan', 'learning_listing', 'maintenance')
  - `entity_id` `BIGINT NOT NULL`
  - `action` `VARCHAR(50) NOT NULL` ('CREATED', 'UPDATED', 'DELETED', 'CANCELLED', 'BORROWED', 'RETURNED')
  - `details` `JSONB NOT NULL DEFAULT '{}'`
  - `ip_address` `INET`
  - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key:** `log_id`
  - **Foreign Key:** `actor_user_id -> users(user_id)` (ON DELETE SET NULL)
* **Index:** `audit_details_gin_idx USING gin(details)`
* **Entity Type:** Append-Only System Log

---

### 20. `notifications` (User Communication Queue)
* **Description:** In-app notifications generated by system state changes.
* **Attributes:**
  - `notification_id` `BIGINT GENERATED ALWAYS AS IDENTITY` (PK)
  - `user_id` `BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE` (FK)
  - `type` `VARCHAR(50) NOT NULL` ('booking_confirmed', 'booking_cancelled', 'loan_due', 'registration_received')
  - `title` `VARCHAR(150) NOT NULL`
  - `body` `TEXT NOT NULL`
  - `link` `VARCHAR(255)`
  - `is_read` `BOOLEAN NOT NULL DEFAULT false`
  - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
* **Keys:**
  - **Primary Key:** `notification_id`
  - **Foreign Key:** `user_id -> users(user_id)` (ON DELETE CASCADE)
* **Index:** `notifications_unread_idx ON notifications(user_id) WHERE is_read = false`
* **Entity Type:** Dependent Entity

---

# Part 3: Relationship Sets & ER-Modeling Guide

Use this section to construct your official Entity-Relationship (ER) diagram in **Chen's Notation** or **Crow's Foot Notation**:

```
[Entity 1] ─── (Relationship Diamond) ─── [Entity 2]
    │                                          │
(Attributes)                              (Attributes)
```

### Complete Relationship Sets Table

| # | Relationship Set Name | Entity Set 1 ($E_1$) | Entity Set 2 ($E_2$) | Cardinality Ratio | Participation Constraint ($E_1 : E_2$) | Descriptive Attributes | Foreign Key Implementation |
|---|---|---|---|---|---|---|---|
| **R1** | `User_Bookings` | `USERS` | `RESERVATIONS` | $1 : N$ | Optional : Mandatory (Total) | — | `reservations.user_id` |
| **R2** | `Resource_Allocations` | `RESOURCES` | `RESERVATIONS` | $1 : N$ | Optional : Mandatory (Total) | — | `reservations.resource_id` |
| **R3** | `Resource_Location` | `BLOCKS` | `RESOURCES` | $1 : N$ | Optional : Mandatory (Total) | — | `resources.block_code` |
| **R4** | `Resource_Equipped` | `RESOURCES` | `AMENITIES` | $M : N$ | Optional : Optional | `assigned_at` | Junction `resource_amenities` |
| **R5** | `Resource_Photos` | `RESOURCES` | `RESOURCE_IMAGES` | $1 : N$ | Optional : Mandatory (Total) | — | `resource_images.resource_id` |
| **R6** | `Maintenance_Blocks` | `RESOURCES` | `MAINTENANCE_WINDOWS` | $1 : N$ | Optional : Mandatory (Total) | — | `maintenance_windows.resource_id` |
| **R7** | `Equipment_Loans` | `EQUIPMENT` | `EQUIPMENT_LOANS` | $1 : N$ | Optional : Mandatory (Total) | — | `equipment_loans.equipment_id` |
| **R8** | `User_Loans` | `USERS` | `EQUIPMENT_LOANS` | $1 : N$ | Optional : Mandatory (Total) | — | `equipment_loans.user_id` |
| **R9** | `Peer_Hosting` | `USERS` | `LEARNING_LISTINGS` | $1 : N$ | Optional : Mandatory (Total) | — | `learning_listings.teacher_id` |
| **R10**| `Skill_Classification`| `SKILLS` | `LEARNING_LISTINGS` | $1 : N$ | Optional : Mandatory (Total) | — | `learning_listings.skill_id` |
| **R11**| `Peer_Attendance` | `USERS` | `LEARNING_LISTINGS` | $M : N$ | Optional : Optional | `status`, `registered_at` | Junction `learning_requests` |
| **R12**| `Event_Host_Space` | `RESERVATIONS` | `LEARNING_LISTINGS` | $1 : 1$ | Optional : Optional | — | `learning_listings.reservation_id` |
| **R13**| `Event_Enrollment` | `RESERVATIONS` | `EVENT_REGISTRATIONS`| $1 : N$ | Optional : Mandatory (Total) | — | `event_registrations.reservation_id` |
| **R14**| `Leader_Registration`| `USERS` | `EVENT_REGISTRATIONS`| $1 : N$ | Optional : Mandatory (Total) | — | `event_registrations.leader_user_id` |
| **R15**| `Team_Roster` | `REGISTRATIONS` | `USERS` | $M : N$ | Mandatory : Optional | `is_leader`, `added_at` | Junction `registration_members` |
| **R16**| `Payment_Settlement` | `REGISTRATIONS` | `FEE_TRANSACTIONS` | $1 : N$ | Optional : Mandatory (Total) | — | `fee_transactions.registration_id` |
| **R17**| `Payment_Payer` | `USERS` | `FEE_TRANSACTIONS` | $1 : N$ | Optional : Mandatory (Total) | — | `fee_transactions.payer_user_id` |
| **R18**| `Audit_Tracking` | `USERS` | `AUDIT_LOGS` | $1 : N$ | Optional : Optional (Partial) | — | `audit_logs.actor_user_id` |
| **R19**| `User_Notification` | `USERS` | `NOTIFICATIONS` | $1 : N$ | Optional : Mandatory (Total) | — | `notifications.user_id` |
| **R20**| `User_Sessions` | `USERS` | `USER_SESSIONS` | $1 : N$ | Optional : Mandatory (Total) | — | `user_sessions.user_id` |

---

### Step-by-Step ER Diagram Construction Rules

When drawing your ER diagram in software or on paper:
1. **Regular (Strong) Entities:** Draw as a single solid rectangle (e.g. `USERS`, `RESOURCES`, `EQUIPMENT`, `SKILLS`, `BLOCKS`, `AMENITIES`).
2. **Weak Entities:** Draw as a double rectangle (e.g. `RESOURCE_IMAGES`, `USER_SESSIONS`, `FEE_TRANSACTION_EVENTS`).
3. **Identifying Relationships:** Draw as a double diamond for weak entities (e.g. `Has_Photo` connecting `RESOURCES` to `RESOURCE_IMAGES`).
4. **Primary Key Attributes:** Underline with a solid line (e.g. <ins>`user_id`</ins>, <ins>`resource_id`</ins>).
5. **Multi-valued Attributes:** SeatSync has **zero** multi-valued attributes because all repeating elements (amenities, photos, team members) have been decomposed into first-class relations in 1NF!
6. **Derived Attributes:** Draw with a dashed oval (e.g. `department`, `admission_year`, `program_code` in `USERS`, and `buffer_end` in `RESERVATIONS`).
7. **Cardinality Constraints:** Label edges with $1$ and $N$ (or use Crow's Foot branches).
8. **Total Participation:** Draw as a double line (e.g. every `RESERVATIONS` tuple **must** connect to a `RESOURCES` tuple).

---

# Part 4: Functional Dependencies & Normalization Proofs

This section provides the mathematical proofs demonstrating why the database achieves **Boyce-Codd Normal Form (BCNF)** across all core relation schemas.

---

## 1. Mathematical Background

* **Functional Dependency ($X \to Y$):** A constraint between two attribute sets $X, Y \subseteq R$ such that if two tuples agree on $X$, they must agree on $Y$.
* **Full Functional Dependency:** $X \to Y$ is full if removing any attribute $A \in X$ invalidates the dependency:
  $$\forall A \in X, \quad (X \setminus \{A\}) \not\to Y$$
* **Partial Functional Dependency:** $X \to Y$ is partial if there exists $A \in X$ such that $(X \setminus \{A\}) \to Y$. (Violates 2NF).
* **Transitive Functional Dependency:** $X \to Z$ is transitive if $X \to Y$ and $Y \to Z$, where $Y$ is non-key and $Y \not\to X$. (Violates 3NF).
* **Boyce-Codd Normal Form (BCNF):** Schema $R$ is in BCNF if for every non-trivial functional dependency $X \to Y$:
  $$\mathbf{X \text{ is a Super Key of } R}$$

---

## 2. Table-by-Table Normalization Analysis

### Schema 1: `users`
* **Attributes:** $\{ \text{user\_id}, \text{email}, \text{roll\_number}, \text{password\_hash}, \text{full\_name}, \text{role}, \text{department}, \text{admission\_year}, \text{program\_code} \}$
* **Functional Dependencies ($F$):**
  1. $\text{user\_id} \to \text{email}, \text{roll\_number}, \text{password\_hash}, \text{full\_name}, \text{role}, \text{department}, \text{admission\_year}, \text{program\_code}$
  2. $\text{email} \to \text{user\_id}, \text{roll\_number}, \text{password\_hash}, \text{full\_name}, \text{role}, \text{department}, \text{admission\_year}, \text{program\_code}$
  3. $\text{roll\_number} \to \text{user\_id}, \text{email}, \text{password\_hash}, \text{full\_name}, \text{role}, \text{department}, \text{admission\_year}, \text{program\_code}$
  4. $\text{roll\_number} \to \text{department}, \text{admission\_year}, \text{program\_code}$
* **Attribute Closures:**
  - $(\text{user\_id})^+ = U$
  - $(\text{email})^+ = U$
  - $(\text{roll\_number})^+ = U$
* **Candidate Keys:** $\{\text{user\_id}\}$, $\{\text{email}\}$, $\{\text{roll\_number}\}$
* **Proof:**
  - **1NF:** All attributes are atomic scalars.
  - **2NF:** Candidate keys are single attributes; no partial dependencies exist.
  - **3NF & BCNF:** In all dependencies $1, 2, 3, 4$, the determinant on the left-hand side ($\text{user\_id}$, $\text{email}$, $\text{roll\_number}$) is a candidate key (and therefore a super key). Thus, the schema is strictly in **BCNF**.

---

### Schema 2: `resources`
* **Attributes:** $\{ \text{resource\_id}, \text{code}, \text{name}, \text{block\_code}, \text{floor}, \text{kind}, \text{capacity}, \text{min\_occupancy}, \text{description} \}$
* **Functional Dependencies ($F$):**
  1. $\text{resource\_id} \to \text{code}, \text{name}, \text{block\_code}, \text{floor}, \text{kind}, \text{capacity}, \text{min\_occupancy}, \text{description}$
  2. $\text{code} \to \text{resource\_id}, \text{name}, \text{block\_code}, \text{floor}, \text{kind}, \text{capacity}, \text{min\_occupancy}, \text{description}$
* **Candidate Keys:** $\{\text{resource\_id}\}$, $\{\text{code}\}$
* **Proof:**
  - Both determinants $\text{resource\_id}$ and $\text{code}$ are candidate keys.
  - Every non-trivial FD has a super key on its left-hand side.
  - **Conclusion:** Strictly in **BCNF**.

---

### Schema 3: `resource_amenities` (Decomposed Junction Table)
* **Attributes:** $\{ \text{resource\_id}, \text{amenity\_id}, \text{assigned\_at} \}$
* **Functional Dependencies ($F$):**
  1. $\{\text{resource\_id}, \text{amenity\_id}\} \to \text{assigned\_at}$
* **Candidate Key:** $\{\text{resource\_id}, \text{amenity\_id}\}$ (Composite Key)
* **Proof:**
  - If amenities were stored in `resources` as a CSV list, it would violate 1NF.
  - If stored with amenity names in `resource_amenities`, then $\text{amenity\_id} \to \text{amenity\_name}$ would represent a partial dependency violating 2NF.
  - In SeatSync, amenity descriptions live in `amenities(amenity\_id, name)`.
  - The determinant $\{\text{resource\_id}, \text{amenity\_id}\}$ is the candidate key.
  - **Conclusion:** Strictly in **BCNF**.

---

### Schema 4: `equipment` and `equipment_loans` (Lossless Join Decomposition)
* **Unnormalized Alternative:**
  $R_{\text{bad}}(\underline{\text{loan\_id}}, \text{equipment\_id}, \text{equipment\_name}, \text{category}, \text{total\_qty}, \text{user\_id}, \text{borrowed\_at})$
  - In $R_{\text{bad}}$, $\text{equipment\_id} \to \text{equipment\_name}, \text{category}, \text{total\_qty}$.
  - This is a partial/transitive dependency on a non-candidate key, causing update anomalies.
* **SeatSync Normalized Decomposition:**
  1. $R_1 = \text{equipment}(\underline{\text{equipment\_id}}, \text{code}, \text{name}, \text{category}, \text{total\_quantity}, \text{available\_quantity})$
     - FD: $\text{equipment\_id} \to \text{code}, \text{name}, \text{category}, \text{total\_quantity}, \text{available\_quantity}$ (BCNF)
  2. $R_2 = \text{equipment\_loans}(\underline{\text{loan\_id}}, \text{equipment\_id}, \text{user\_id}, \text{quantity}, \text{borrowed\_at}, \text{due\_at})$
     - FD: $\text{loan\_id} \to \text{equipment\_id}, \text{user\_id}, \text{quantity}, \text{borrowed\_at}, \text{due\_at}$ (BCNF)
* **Proof of Lossless Join:**
  $$R_1 \cap R_2 = \{\text{equipment\_id}\}$$
  Since $\{\text{equipment\_id}\} \to R_1$, the intersection is a super key of $R_1$.
  By the **Lossless-Join Theorem**, joining $R_1 \bowtie R_2$ reproduces the original relation with **zero spurious tuples**.
* **Proof of Dependency Preservation:**
  All functional dependencies in $F$ are testable within $R_1$ or $R_2$ directly without computing a join.
  **Conclusion:** Strictly **Dependency Preserving and in BCNF**.

---

# Part 5: Visual Dependency Diagrams for Report Drawing

Copy these diagrams directly into your project report or presentation slides to illustrate functional dependencies.

### 1. Functional Dependency Diagram: `users`
```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                                    USERS                                        │
├────────────┬──────────────┬─────────────┬───────────┬────────────┬──────────────┤
│  user_id   │ roll_number  │    email    │ full_name │    role    │  department  │
└─────┬──────┴──────┬───────┴──────┬──────┴─────▲─────┴─────▲──────┴──────▲───────┘
      │ (CK 1)      │ (CK 2)       │ (CK 3)     │           │             │
      │             └──────────────┼────────────┴───────────┘             │
      │                            │                                      │
      │                            └──────────────────────────────────────┘
      │                                                                   │
      └────────────────── Determines all non-prime attributes ────────────┘
      
      [All determinants are Candidate Keys -> No Transitive or Partial FDs -> BCNF]
```

---

### 2. Functional Dependency Diagram: `resources` & `resource_amenities`
```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                                  RESOURCES                                      │
├───────────────┬────────────┬────────────┬──────────┬───────────┬────────────────┤
│  resource_id  │    code    │    name    │ block_code floor     │    capacity    │
└───────┬───────┴─────┬──────┴─────▲──────┴────▲─────┴─────▲─────┴────────▲───────┘
        │ (CK 1)      │ (CK 2)     │           │           │              │
        └─────────────┴────────────┴───────────┴───────────┴──────────────┘
                                          │
                                 Identifies in junction
                                          ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              RESOURCE_AMENITIES                                 │
├────────────────────────────┬─────────────────────────────┬──────────────────────┤
│        resource_id         │         amenity_id          │     assigned_at      │
└─────────────┬──────────────┴──────────────┬──────────────┴──────────▲───────────┘
              │                             │                         │
              └──────────────┬──────────────┘                         │
                             │ (Composite Candidate Key)               │
                             └────────── Full Functional Dependency ───┘
```

---

### 3. Functional Dependency Diagram: `equipment` & `equipment_loans`
```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                                  EQUIPMENT                                      │
├────────────────────────────┬─────────────────────────────┬──────────────────────┤
│        equipment_id        │            code             │  name, stock, etc.   │
└─────────────┬──────────────┴──────────────┬──────────────┴──────────▲───────────┘
              │ (CK 1)                      │ (CK 2)                  │
              └─────────────────────────────┴─────────────────────────┘
                                          │
                            Referenced as Foreign Key
                                          ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                               EQUIPMENT_LOANS                                   │
├───────────────┬────────────────────────────┬─────────────┬──────────────────────┤
│    loan_id    │        equipment_id        │   user_id   │  quantity, borrowed  │
└───────┬───────┴────────────────────────────┴─────────────┴──────────▲───────────┘
        │ (CK 1)                                                      │
        └──────────────── Full Functional Dependency ─────────────────┘
```

---

# Part 6: Database Invariants, Triggers & Constraint Catalog

The table below catalogs the technical mechanics preventing data corruption across SeatSync:

| Invariant / Rule | Constraint Type | Enforced Where | Error Raised / Mechanism |
|---|---|---|---|
| **Weekend-Only Scheduling** | Domain `CHECK` | `reservations` | Rejects Monday–Friday bookings in IST (`reservation_weekend_start`) |
| **Duration (30m to 4h)** | Domain `CHECK` | `reservations` | Rejects bookings outside [30 min, 4 hours] (`reservation_duration`) |
| **Zero Double-Booking** | `EXCLUDE USING gist` | `reservations` | Throws SQLSTATE `23P01` (`no_overlapping_reservations`) |
| **15-Min Buffer** | Trigger + `EXCLUDE` | `reservations` | `trg_reservation_buffer` calculates `buffer_end = end_time + 15 min` |
| **Seminar Occupancy** | PL/pgSQL Trigger | `reservations` | `fn_validate_reservation` enforces >150 for Krishna, >80 for Hundri |
| **Capacity Cap** | PL/pgSQL Trigger | `reservations` | Rejects reservations where `expected_attendees > capacity` |
| **Maintenance Lock** | PL/pgSQL Trigger | `reservations` | Rejects bookings colliding with active `maintenance_windows` |
| **Student Roll Email** | Domain `CHECK` | `users` | Forces `email = LOWER(roll_number) \|\| '@iiitk.ac.in'` |
| **Single Admin** | Partial Unique Index| `users` | `users_single_admin ON users(role) WHERE role = 'admin'` |
| **Non-Negative Stock** | Domain `CHECK` | `equipment` | `available_quantity BETWEEN 0 AND total_quantity` |
| **Atomicity in Borrowing**| `withTransaction` | Backend Service | Decrements stock and inserts loan row in single atomic transaction |
| **Peer Capacity (Max 4)** | Row Lock + Trigger | `learning_listings` | `SELECT ... FOR UPDATE` + capacity check rejects 5th learner with `409` |
| **Paise Financial Ledger**| Domain `CHECK` | `fee_transactions` | Integer `amount_paise > 0`; floating point numbers prohibited |
| **Idempotency** | Unique Index | `fee_transactions` | Unique `idempotency_key` rejects duplicate payment retries (`23505`) |
| **Append-Only Retention** | PL/pgSQL Trigger | `fee_transaction_events` | `protect_fee_event_update` forbids UPDATE; purge requires $\ge 7$ days |

