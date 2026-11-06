# DBMS Documentation 06: Concurrency and Isolation Level Live Demonstration Scripts

This document provides step-by-step dual-terminal scripts (`psql` Session 1 and Session 2) to reproduce and demonstrate transaction isolation levels, concurrency anomalies, row locks, deadlocks, and GiST exclusion conflict handling during viva evaluation.

---

## Demo 1: Preventing Double-Booking via GiST Exclusion (SQLSTATE 23P01)

### Objective
Prove that PostgreSQL's GiST exclusion constraint serializes and rejects concurrent overlapping reservations at the storage engine level.

### Setup
Connect two separate terminal windows to the database:
```bash
# Terminal 1 & 2:
psql -h localhost -U postgres -d seatsync_db
```

### Execution Steps

| Step | Session 1 (Student A) | Session 2 (Student B) |
|---|---|---|
| 1 | `BEGIN;` | `BEGIN;` |
| 2 | `INSERT INTO reservations (resource_id, user_id, title, purpose, start_time, end_time, expected_attendees) VALUES (1, 1, 'Math Study', 'workshop', '2026-11-07 10:00:00+05:30', '2026-11-07 12:00:00+05:30', 25);` <br>*(Rows inserted into transaction buffer)* | *(Wait)* |
| 3 | *(Wait)* | `INSERT INTO reservations (resource_id, user_id, title, purpose, start_time, end_time, expected_attendees) VALUES (1, 2, 'Physics Lab', 'workshop', '2026-11-07 11:30:00+05:30', '2026-11-07 13:30:00+05:30', 20);` <br>*(Session 2 blocks/hangs waiting for Session 1 to finish)* |
| 4 | `COMMIT;` | **Output in Session 2 immediately upon Session 1 commit:** <br>`ERROR: conflicting key value violates exclusion constraint "no_overlapping_reservations"` <br>`DETAIL: Key (resource_id, tstzrange(start_time, buffer_end))=(1, ["2026-11-07 11:30:00+05:30","2026-11-07 13:45:00+05:30")) conflicts with existing key...` <br>`SQLSTATE: 23P01` |

---

## Demo 2: Preventing the Lost Update Problem via `SELECT ... FOR UPDATE`

### Objective
Demonstrate how SeatSync protects peer-study session seat allocations from concurrent overselling using pessimistic row locks.

### Execution Steps

| Step | Session 1 (Learner A) | Session 2 (Learner B) |
|---|---|---|
| 1 | `BEGIN;` | `BEGIN;` |
| 2 | `SELECT listing_id, registered_count, capacity FROM learning_listings WHERE listing_id = 1 FOR UPDATE;` <br>*(Row locked in Exclusive mode by Session 1)* | *(Wait)* |
| 3 | *(Wait)* | `SELECT listing_id, registered_count, capacity FROM learning_listings WHERE listing_id = 1 FOR UPDATE;` <br>*(Session 2 blocks automatically)* |
| 4 | `UPDATE learning_listings SET registered_count = registered_count + 1 WHERE listing_id = 1;` <br>`COMMIT;` | *(Session 2 unblocks immediately, reads the newly incremented registered_count = 4, evaluates capacity, and avoids the lost update!)* <br>`COMMIT;` |

---

## Demo 3: Non-Repeatable Read in `READ COMMITTED` vs `REPEATABLE READ`

### Objective
Demonstrate the difference between PostgreSQL's default `READ COMMITTED` isolation level and `REPEATABLE READ`.

### Part A: Read Committed (Non-Repeatable Read Occurs)

| Step | Session 1 (Observer) | Session 2 (Mutator) |
|---|---|---|
| 1 | `BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED;` | `BEGIN;` |
| 2 | `SELECT available_quantity FROM equipment WHERE equipment_id = 1;` <br>*(Returns 10)* | *(Wait)* |
| 3 | *(Wait)* | `UPDATE equipment SET available_quantity = 8 WHERE equipment_id = 1;` <br>`COMMIT;` |
| 4 | `SELECT available_quantity FROM equipment WHERE equipment_id = 1;` <br>*(Returns 8! The read was non-repeatable within the same transaction)* | *(Wait)* |
| 5 | `COMMIT;` | |

### Part B: Repeatable Read (Snapshot Isolation Prevents It)

| Step | Session 1 (Observer) | Session 2 (Mutator) |
|---|---|---|
| 1 | `BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ;` | `BEGIN;` |
| 2 | `SELECT available_quantity FROM equipment WHERE equipment_id = 1;` <br>*(Returns 8)* | *(Wait)* |
| 3 | *(Wait)* | `UPDATE equipment SET available_quantity = 5 WHERE equipment_id = 1;` <br>`COMMIT;` |
| 4 | `SELECT available_quantity FROM equipment WHERE equipment_id = 1;` <br>*(Returns 8! Snapshot isolation guarantees transaction sees its original snapshot)* | *(Wait)* |
| 5 | `COMMIT;` | |

---

## Demo 4: Forced Deadlock Demonstration and Automatic Resolution (SQLSTATE 40P01)

### Objective
Demonstrate how the DBMS detects circular dependency in the Wait-For Graph (WFG) and aborts one transaction to preserve system liveness.

### Execution Steps

| Step | Session 1 | Session 2 |
|---|---|---|
| 1 | `BEGIN;` | `BEGIN;` |
| 2 | `UPDATE equipment SET available_quantity = available_quantity - 1 WHERE equipment_id = 1;` | `UPDATE equipment SET available_quantity = available_quantity - 1 WHERE equipment_id = 2;` |
| 3 | `UPDATE equipment SET available_quantity = available_quantity - 1 WHERE equipment_id = 2;` <br>*(Session 1 blocks waiting for equipment 2)* | *(Wait)* |
| 4 | *(Wait)* | `UPDATE equipment SET available_quantity = available_quantity - 1 WHERE equipment_id = 1;` <br>*(Circular wait detected by PostgreSQL lock manager!)* |
| 5 | *(Wait ~1 second)* | **PostgreSQL Deadlock Detector fires:** <br>`ERROR: deadlock detected` <br>`DETAIL: Process 18402 waits for ShareLock on transaction 9284; Process 19204 waits for ShareLock on transaction 9283.` <br>`HINT: See server log for query details.` <br>`SQLSTATE: 40P01` |
| 6 | *(Session 1 unblocks and succeeds)* <br>`COMMIT;` | *(Session 2 issues `ROLLBACK`)* |

