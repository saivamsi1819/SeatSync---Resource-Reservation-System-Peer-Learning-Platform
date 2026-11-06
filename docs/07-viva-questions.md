# SeatSync DBMS Viva Questions & Model Answers

This guide contains the most probable questions asked during database laboratory and viva examinations, complete with rigorous theoretical foundations and concrete examples from the **SeatSync** codebase.

---

## Category 1: Relational Model, Keys & Integrity Constraints

### Q1: What is a Candidate Key, Primary Key, and Super Key? Identify them in SeatSync.
* **Super Key:** Any set of attributes within a schema that uniquely identifies each tuple (e.g., in `users`: `{user_id}`, `{email}`, `{roll_number}`, `{user_id, email}`, `{user_id, roll_number, full_name}`).
* **Candidate Key:** A minimal super key—no proper subset can uniquely identify the tuple. In SeatSync's `users` table:
  1. `user_id`
  2. `email`
  3. `roll_number` (for students)
* **Primary Key:** The candidate key chosen by the database architect as the primary identifier. In `users`, `user_id` (BIGINT GENERATED ALWAYS AS IDENTITY) is the primary key.
* **Composite Key:** In `resource_amenities`, the primary key is `(resource_id, amenity_id)`. Neither alone is unique, but their Cartesian combination is.

### Q2: Explain Entity Integrity vs Referential Integrity. How are they enforced?
* **Entity Integrity:** Mandates that no primary key attribute can accept a `NULL` value, ensuring every entity instance can be distinguished. Enforced by `PRIMARY KEY` which implicitly enforces `NOT NULL` and `UNIQUE`.
* **Referential Integrity:** Mandates that a foreign key value in a referencing relation must either match an existing candidate key value in the referenced relation or be `NULL`.
* **In SeatSync:**
  - `reservations.user_id REFERENCES users(user_id) ON DELETE RESTRICT` (a user with bookings cannot be abruptly deleted).
  - `resource_images.resource_id REFERENCES resources(resource_id) ON DELETE CASCADE` (deleting a room automatically purges its associated photos).
  - `audit_logs.actor_user_id REFERENCES users(user_id) ON DELETE SET NULL` (deleting an account retains historical audit accountability).

### Q3: What is Three-Valued Logic (3VL) in SQL? How did migration 009 fix a critical bug?
* In SQL, boolean expressions evaluate to `TRUE`, `FALSE`, or `UNKNOWN` (when `NULL` is involved).
* **CHECK constraint evaluation rule:** A CHECK constraint is violated **only if the predicate evaluates to `FALSE`**. If it evaluates to `UNKNOWN`, the row is accepted!
* **The Bug in SeatSync:** A check was written as `CHECK (entry_fee_amount > 0)`. When an event was free, `entry_fee_amount` was `NULL`. `NULL > 0` evaluates to `UNKNOWN`, so the check passed silently even if `has_entry_fee = true`.
* **The Fix (Migration 009):** Guarded all nullable comparisons with explicit nullability checks:
  ```sql
  CHECK (
    (has_entry_fee = false AND entry_fee_amount IS NULL) OR
    (has_entry_fee = true AND entry_fee_amount IS NOT NULL AND entry_fee_amount > 0)
  )
  ```

---

## Category 2: Functional Dependencies & Normalization

### Q4: State the definitions of 1NF, 2NF, 3NF, and BCNF. Is SeatSync in BCNF?
1. **1NF (First Normal Form):** Every attribute value must be atomic (indivisible) and no repeating groups exist.
   - *SeatSync:* Amenities are stored as individual rows in `resource_amenities`, not as a CSV string or unindexed array in `resources`.
2. **2NF (Second Normal Form):** Must be in 1NF and have **no partial dependencies** (no non-prime attribute may depend on a proper subset of any candidate key).
   - *SeatSync:* In `resource_amenities (resource_id, amenity_id)`, there are no descriptive columns of the amenity itself; amenity names live in `amenities`.
3. **3NF (Third Normal Form):** Must be in 2NF and have **no transitive dependencies** ($X \to Y$ where $Y$ is not prime and $X$ is not a super key).
   - *SeatSync:* In `users`, we do not store `department_name` alongside `department_code` to avoid transitive dependency.
4. **BCNF (Boyce-Codd Normal Form):** For every non-trivial functional dependency $X \to Y$, **$X$ must be a super key**.
   - *SeatSync Proof:* All tables are in BCNF. Generated columns like `department` in `users` depend on `roll_number`, which is a candidate key with a unique index.

### Q5: What is Lossless-Join Decomposition?
* A decomposition of schema $R$ into $R_1$ and $R_2$ is lossless with respect to a set of functional dependencies $F$ if and only if:
  $$R_1 \cap R_2 \to R_1 \quad \text{or} \quad R_1 \cap R_2 \to R_2$$
  That is, the common attributes must form a super key of at least one of the decomposed schemas.
* In SeatSync: Decomposing `resources` and `amenities` into `resources`, `amenities`, and `resource_amenities` is lossless because `resources \cap resource_amenities = {resource_id}`, which is the primary key of `resources`.

---

## Category 3: Transactions, Concurrency & ACID

### Q6: Define the ACID properties and explain how SeatSync achieves each.
* **Atomicity:** All operations within a transaction succeed, or all are rolled back.
  - *SeatSync:* Implemented using `withTransaction(async (client) => { ... })` wrapping `BEGIN`, `COMMIT`, and `ROLLBACK`. For instance, booking a room inserts the reservation, validates constraints, and writes the audit log inside one atomic transaction.
* **Consistency:** The database transitions from one valid state satisfying all invariants to another.
  - *SeatSync:* 15 migrations containing CHECK constraints, foreign keys, triggers, and exclusion indexes guarantee integrity.
* **Isolation:** Uncommitted transactions are invisible to other transactions.
  - *SeatSync:* Uses PostgreSQL's MVCC (Multi-Version Concurrency Control) at default `READ COMMITTED`, reinforced with explicit `SELECT ... FOR UPDATE` row locks during peer study seat claims.
* **Durability:** Committed state changes survive crashes and power failures.
  - *SeatSync:* Guaranteed by PostgreSQL's Write-Ahead Log (WAL) with synchronous fsync.

### Q7: What is an Exclusion Constraint (GiST) and why is it superior to application-level checks?
* An application-level check (e.g., `if (await checkBookingOverlap()) book()`) suffers from a **Time-of-Check to Time-of-Use (TOCTOU)** race condition. Between the select and insert, another process inserts an overlapping slot.
* PostgreSQL's `EXCLUDE USING gist (resource_id WITH =, tstzrange(start_time, buffer_end) WITH &&)` enforces generalized uniqueness over non-scalar domains (time ranges).
* During index insertion, PostgreSQL acquires a lock on the GiST index page. If an intersecting range exists, it throws SQLSTATE `23P01` (`exclusion_violation`) before the transaction can commit.

### Q8: What is Two-Phase Locking (2PL) and Strict 2PL?
* **2PL:** A transaction acquires locks during its growing phase and releases locks during its shrinking phase. Once a lock is released, no new lock may be acquired. Guarantees conflict serializability.
* **Strict 2PL:** All exclusive (write) locks must be held until the transaction commits or aborts. Prevents cascading rollbacks.
* In PostgreSQL: Explicit row locks (`SELECT ... FOR UPDATE`) and table locks are held until transaction commit/rollback, adhering to Strict 2PL.

---

## Category 4: Storage, Indexing & Query Optimization

### Q9: What is the difference between B-Tree, GiST, and GIN indexes in PostgreSQL?
1. **B-Tree (Balanced Tree):**
   - Best for equality (`=`) and range queries (`<, <=, >, >=, BETWEEN`) on scalar, 1-dimensional orderable data types (integers, strings, timestamps).
   - SeatSync uses B-Tree on `users(roll_number)`, `reservations(start_time)`.
2. **GiST (Generalized Search Tree):**
   - An extensible balanced tree structure for non-scalar, multi-dimensional data types (geometric shapes, network addresses, time ranges).
   - Uses the `&&` (overlap) operator for continuous time intervals (`tstzrange`).
   - SeatSync uses `btree_gist` on `(resource_id, tstzrange(start_time, buffer_end))`.
3. **GIN (Generalized Inverted Index):**
   - Maps elements/tokens to a sorted list of tuple IDs that contain that element. Ideal for composite objects (arrays, JSONB, full-text search `tsvector`).
   - SeatSync uses GIN on `learning_listings(search_vector)` for fast textual search and `audit_logs(details)` for JSONB key-value queries.

### Q10: How does EXPLAIN ANALYZE work?
* `EXPLAIN` asks the PostgreSQL query planner to output the estimated execution plan (cost, rows, width).
* `EXPLAIN ANALYZE` actually executes the query, records true elapsed wall-clock time, actual row counts, and memory/buffer usage.
* Key metrics:
  - **Seq Scan vs Index Scan:** Seq scan reads every heap page sequentially; index scan traverses the index tree to locate specific tuple pointers (TIDs).
  - **Startup Cost vs Total Cost:** `cost=0.00..8.25`. First number is disk page fetch to return the first row; second is total cost to fetch all rows.

### Q11: Why are images stored as `BYTEA` in a separate `resource_images` table instead of inside `resources`?
* If stored inside `resources`, fetching the room catalogue (`SELECT * FROM resources`) would load megabytes of binary image data from disk into the database buffer pool and over the network, causing massive cache thrashing.
* By isolating photos in `resource_images`, PostgreSQL stores large blobs in its out-of-line **TOAST (The Oversized-Attribute Storage Technique)** table. Catalogue queries remain blazing fast (<2 ms).

---

## Category 5: Concurrency Anomalies & Isolation Levels

### Q12: Define the four ANSI SQL Isolation Levels and the anomalies they prevent.

| Isolation Level | Dirty Read | Non-Repeatable Read | Phantom Read | Serialization Anomaly |
|---|---|---|---|---|
| **Read Uncommitted** | Possible (in SQL-92, not PG) | Possible | Possible | Possible |
| **Read Committed** (PG Default) | Prevented | Possible | Possible | Possible |
| **Repeatable Read** | Prevented | Prevented | Prevented (in PG via MVCC) | Possible |
| **Serializable** | Prevented | Prevented | Prevented | Prevented |

*Note on PostgreSQL:* PostgreSQL's Read Uncommitted behaves identically to Read Committed because MVCC never reads uncommitted tuple versions.

### Q13: What is the Lost Update problem? How does SeatSync prevent it?
* **Problem:** Transaction A reads inventory $X = 10$. Transaction B reads $X = 10$. A decrements and writes $9$. B decrements and writes $9$. True final count should be $8$, but one update was lost!
* **SeatSync Solution:**
  1. For peer study registration: `SELECT registered_count FROM learning_listings WHERE listing_id = $1 FOR UPDATE`. This locks the tuple so Transaction B waits until A commits.
  2. For equipment stock: atomic SQL updates: `UPDATE equipment SET available_quantity = available_quantity - 1 WHERE equipment_id = $1 AND available_quantity >= 1`.

