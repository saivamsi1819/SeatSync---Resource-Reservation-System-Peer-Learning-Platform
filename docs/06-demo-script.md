# SeatSync 10-Minute Evaluation Demo Script

> **Target Audience:** Course Professor and Teaching Assistant  
> **Evaluation Focus:** Real-world database implementation, relational modeling, integrity constraints, ACID transactions, exclusion indexing, and PostgreSQL 16 internal diagnostics.  
> **Prerequisites:** PostgreSQL 16 running with `seatsync_db`, backend running on port 5000, frontend on port 3000.

---

## Quick Reference Summary

| Minute | Segment | Core Concepts Demonstrated | What to Show on Screen |
|---|---|---|---|
| **00:00 – 01:30** | 1. Introduction & Architecture | 3-tier architecture, no-ORM raw SQL philosophy, schema migrations | Landing page, system philosophy, `00-workflow.md` |
| **01:30 – 03:30** | 2. Student Workflow & Relational Integrity | Candidate keys, generated columns, domain CHECK constraints | `/register`, `/resources`, Room SH-KRISHNA booking rejection |
| **03:30 – 05:30** | 3. Concurrency, GiST Exclusion & Changeover | GiST exclusion indexing, range types, trigger-maintained buffer | Booking slot, double-booking rejection (`23P01`), 15-min gap |
| **05:30 – 07:00** | 4. Ledger, Atomicity & State Machines | Append-only ledger, idempotency, legal status transitions, row locking | Peer study FCFS 4-seat lock, equipment borrow stock check |
| **07:00 – 09:00** | 5. Admin DBMS Lab Diagnostics | Internal catalogs (`pg_class`, `pg_stat`), B-tree/GiST/GIN, EXPLAIN ANALYZE | `/admin/lab`: Tables, Indexes, Constraints, EXPLAIN execution |
| **09:00 – 10:00** | 6. Verification Harness & Wrap-Up | Automated mathematical verification of 53 assertions | Terminal: `npm run db:verify` (53/53 PASS) |

---

## Detailed Minute-by-Minute Walkthrough

### 00:00 – 01:30 | Segment 1: System Purpose & Database-First Philosophy

1. **Open the browser at `http://localhost:3000/`**.
   - Show the clean institutional landing page for IIITDM Kurnool.
   - *Key Talking Point:* "SeatSync is a database-first campus facility scheduling and peer-learning management system built on PostgreSQL 16. In SeatSync, the database is the supreme authority: business logic, concurrency control, and scheduling conflicts are enforced directly inside PostgreSQL using relational algebra, triggers, and exclusion constraints—not fragile application-level checks."
2. **Explain the Tech Stack:**
   - Database: PostgreSQL 16 (`btree_gist` extension enabled).
   - Backend: Node.js with raw `pg` queries (explicitly zero ORM to prevent abstraction leaks and ensure full mastery of SQL).
   - Frontend: React + TypeScript styled with an institutional editorial theme (Paper, Forest, Clay).

---

### 01:30 – 03:30 | Segment 2: Student Identity, Generated Columns & Relational Integrity

1. **Demonstrate Institutional Roll-Number Enforcement:**
   - Navigate to `/register`.
   - Explain roll number: `124cs0024`.
   - *Key Talking Point:* "PostgreSQL uses generated virtual/stored columns to derive `department = 'cs'`, `admission_year = 2024`, and `program_code = '1'` directly from the roll number using regex extraction. These values cannot drift or be spoofed."
   - Explain CHECK constraint `users_student_identity`: Enforces that student email strictly matches `<roll_number>@iiitk.ac.in`.
2. **Demonstrate Domain Constraints & Minimum Occupancy:**
   - Log in as a student (`124cs0024`).
   - Open `/resources` and select **Seminar Hall Krishna** (capacity 300).
   - Try to submit a weekend booking for only 20 attendees.
   - **Result:** The system displays a database constraint violation: Krishna Hall enforces a minimum occupancy threshold of 150 attendees (`min_occupancy` trigger).
   - Try to book a Monday slot: Rejected immediately by `reservation_weekend_start` CHECK constraint.

---

### 03:30 – 05:30 | Segment 3: GiST Range Exclusion & Changeover Buffer

1. **Demonstrate Zero Double-Booking Guarantee:**
   - Select classroom **AD-101** on a Saturday from `10:00 AM` to `12:00 PM`.
   - Submit the reservation. Booking succeeds and creates an immutable reservation record.
   - Attempt to book **AD-101** from `11:00 AM` to `01:00 PM` in a separate browser tab or window.
   - **Result:** PostgreSQL raises SQLSTATE `23P01` (`exclusion_violation`).
2. **Demonstrate 15-Minute Changeover Padding:**
   - Attempt to book **AD-101** starting at `12:05 PM` (5 minutes after previous booking).
   - **Result:** Rejected!
   - *Key Talking Point:* "A trigger maintains `buffer_end = end_time + interval '15 minutes'`. The GiST exclusion index `no_overlapping_reservations` indexes `(resource_id WITH =, tstzrange(start_time, buffer_end) WITH &&)`. This mathematically guarantees a 15-minute cleaning and equipment transition window between student sessions."

---

### 05:30 – 07:00 | Segment 4: Concurrency Control, Atomicity & Equipment Stock

1. **Demonstrate Pessimistic Row Locking (`SELECT ... FOR UPDATE`):**
   - Navigate to `/learning` (Peer Study Sessions).
   - Explain that each peer-learning session has a strict physical capacity of 4 students.
   - *Key Talking Point:* "To avoid the classic 'lost update' and 'phantom oversell' anomalies, the booking service issues `SELECT capacity, registered_count FROM learning_listings WHERE listing_id = $1 FOR UPDATE`. Concurrent transaction requests queue up; the 5th transaction is rejected by the database trigger before any commit."
2. **Demonstrate Equipment Stock & Referential Integrity:**
   - Navigate to `/equipment`.
   - Show available stock for Digital Oscilloscopes.
   - Borrowing decrements stock transactionally. If stock reaches zero, PostgreSQL CHECK constraint `equipment_stock_non_negative` blocks negative inventory.
   - Returning the equipment increments availability and closes the loan record in a single atomic transaction.

---

### 07:00 – 09:00 | Segment 5: Admin DBMS Lab Diagnostics Workbench

1. **Log in as Administrator:**
   - Navigate to `/admin/lab`.
   - *Key Talking Point:* "The Admin DBMS Lab is a dedicated diagnostics console providing real-time visibility into PostgreSQL internal catalogs (`pg_class`, `pg_index`, `pg_constraint`, `pg_stat_user_tables`)."
2. **Walk Through the Tabs:**
   - **Tab 1: Tables & Storage:** Show live tuple counts, table size, index size, and total relation size on disk.
   - **Tab 2: Indexes:** Point out B-tree unique indexes, the GiST range index, and the GIN full-text index (`search_vector`).
   - **Tab 3: Integrity Constraints:** Review the active CHECK, FOREIGN KEY, and EXCLUSION constraints.
   - **Tab 4: EXPLAIN ANALYZE:** Click preset queries (e.g., *GiST Range Exclusion Check* or *GIN Full-Text Search*) and execute. Point out Execution Time, Planning Time, Index Scan vs Seq Scan, and Buffers.
   - **Tab 5: Concurrency & ACID:** Show all registered triggers and their event hooks (`BEFORE INSERT`, `AFTER UPDATE`).
   - **Tab 6: Audit Trail Explorer:** Show append-only JSONB audit logs with actor tracking.

---

### 09:00 – 10:00 | Segment 6: Verification Harness & Evaluation Summary

1. **Switch to Terminal and Run the Schema Verifier:**
   ```powershell
   cd backend
   npm run db:verify
   ```
2. **Point out the Results:**
   - 53 independent database-level assertions pass:
     - Weekend check rejection
     - 4-hour max duration enforcement
     - GiST overlap rejection
     - 14-min vs 15-min changeover boundary
     - Seminar hall minimum occupancy trigger
     - Payment idempotency and ledger atomicity
     - 7-day minimum retention enforcement
3. **Closing Remark:**
   - "SeatSync demonstrates complete relational rigor: 3NF/BCNF normalization, advanced PostgreSQL indexing, deterministic ACID transactions, and zero tolerance for application-level data corruption."

---

## Examiner Q&A Quick-Glance

- **"Why not use Prisma or TypeORM?"**  
  *Answer:* ORMs obscure SQL execution plans, cannot express PostgreSQL exclusion constraints (`btree_gist`), fail to handle range types cleanly, and introduce impedance mismatch in transaction management.
- **"How is double-booking prevented under concurrent load?"**  
  *Answer:* Through a database-level GiST exclusion constraint (`no_overlapping_reservations`). Even if two Node.js requests hit the database at the exact microsecond, PostgreSQL serializes the write locks on the index page and rejects the second insert with SQLSTATE `23P01`.
- **"Where are images stored?"**  
  *Answer:* In a dedicated `resource_images` relation as `BYTEA` (TOAST table) to prevent cache thrashing on catalogue queries.

