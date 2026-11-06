# DBMS Documentation 03: Constraints, Triggers, and Business Logic Enforcements

This document cataloging the active database integrity constraints, PL/pgSQL triggers, and state machine enforcements implemented across the 15 schema migrations of **SeatSync**.

---

## 1. Catalog of Migration Layers

| Migration | Purpose | Key Relational Mechanisms Introduced |
|---|---|---|
| `001_foundation.sql` | Base infrastructure | `btree_gist` extension, custom ENUM types (`user_role`, `resource_kind`) |
| `002_identity.sql` | User accounts | Generated columns (`department`, `admission_year`), candidate keys |
| `003_resources.sql` | Facility catalogue | CHECK constraints on room capacities, junction `resource_amenities` |
| `004_reservations.sql` | Campus reservations | Weekend CHECK constraints, GiST exclusion range index, changeover trigger |
| `005_learning.sql` | Peer learning | GIN tsvector full-text search, FCFS capacity locks, composite reviews |
| `006_audit_notifications.sql` | Security & events | Append-only audit trail with JSONB details, in-app notifications |
| `007_views.sql` | Logical independence | Complex views (`v_resource_catalogue`, `v_resource_utilization`) |
| `008_integrity_extras.sql` | Defense-in-depth | Maintenance collision trigger, room state checks |
| `009_fix_fee_constraint.sql` | 3VL SQL fix | Explicit `IS NOT NULL` guards preventing `UNKNOWN` passing checks |
| `010_fees_teams_payments.sql` | Paid events ledger | Paise integer ledger, idempotency keys, append-only fee events |
| `011_pending_team_members.sql` | Deferred identity | Allows roll invitations before user account registration |
| `012_fix_member_resolution.sql` | Trigger resolution | Auto-links pending member records upon user registration |
| `013_name_parts.sql` | Normalized names | Decomposed `full_name` into `first_name`, `middle_name`, `last_name` |
| `014_unified_events_learning.sql` | Unified campus events | Merged room bookings with public event registrations |
| `015_library_learning_registration.sql` | FCFS peer study | Instant FCFS registration for 4-seat library study groups |

---

## 2. Integrity Constraints

### 2.1 Domain & Semantic CHECK Constraints

1. **Weekend-Only Scheduling Rule (`reservations`):**
   ```sql
   CONSTRAINT reservation_weekend_start CHECK (
     EXTRACT(ISODOW FROM (start_time AT TIME ZONE 'Asia/Kolkata')) IN (6, 7)
   ),
   CONSTRAINT reservation_weekend_end CHECK (
     EXTRACT(ISODOW FROM (end_time AT TIME ZONE 'Asia/Kolkata')) IN (6, 7)
   )
   ```
   *Rationale:* Guarantees that campus facilities can only be reserved on Saturdays (6) and Sundays (7) in Indian Standard Time (IST), regardless of client or server timezone.

2. **Duration Boundaries:**
   ```sql
   CONSTRAINT reservation_duration CHECK (
     end_time > start_time AND
     end_time - start_time <= INTERVAL '4 hours' AND
     end_time - start_time >= INTERVAL '30 minutes'
   )
   ```
   *Rationale:* Prevents zero-duration reservations, negative time intervals, and booking monopolization (capped at 4 hours).

3. **Student Roll & Identity Strict Matching:**
   ```sql
   CONSTRAINT users_student_identity CHECK (
     (role = 'admin' AND roll_number IS NULL) OR
     (role = 'student' AND roll_number IS NOT NULL AND
      email = LOWER(roll_number) || '@iiitk.ac.in')
   )
   ```
   *Rationale:* Mathematical guarantee that every student account is bound to their verified institutional email domain.

4. **Equipment Non-Negative Stock:**
   ```sql
   CONSTRAINT equipment_stock_valid CHECK (
     total_quantity >= 0 AND
     available_quantity >= 0 AND
     available_quantity <= total_quantity
   )
   ```

---

## 3. Advanced Exclusion Constraints (GiST)

### 3.1 Non-Overlapping Reservations with Changeover Buffer
```sql
ALTER TABLE reservations
ADD CONSTRAINT no_overlapping_reservations
EXCLUDE USING gist (
  resource_id WITH =,
  tstzrange(start_time, buffer_end, '[)') WITH &&
)
WHERE (status IN ('confirmed', 'pending'));
```

* **Mathematical Mechanics:**
  - `WITH =`: Scalar equality on `resource_id`.
  - `WITH &&`: Interval intersection on timestamp range `tstzrange(start_time, buffer_end, '[)')`.
  - `WHERE (...)`: Partial exclusion index—cancelled reservations do not block new bookings.
* **Why Application-Level Checks Fail:**
  In a high-concurrency environment, two simultaneous requests $R_1$ and $R_2$ for the same room will both check `SELECT count(*) WHERE ...` and see 0 conflicting rows. Both will then execute `INSERT`, resulting in a catastrophic double-booking. The GiST exclusion index serializes index page allocation and raises `23P01` on the second transaction.

---

## 4. Triggers and State Machines (PL/pgSQL)

### 4.1 15-Minute Changeover Maintenance Trigger
```sql
CREATE OR REPLACE FUNCTION fn_set_reservation_buffer()
RETURNS TRIGGER AS $$
BEGIN
  NEW.buffer_end := NEW.end_time + INTERVAL '15 minutes';
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_reservation_buffer
BEFORE INSERT OR UPDATE OF end_time ON reservations
FOR EACH ROW EXECUTE FUNCTION fn_set_reservation_buffer();
```

### 4.2 Minimum Occupancy & Capacity Enforcement Trigger
```sql
CREATE OR REPLACE FUNCTION fn_validate_reservation()
RETURNS TRIGGER AS $$
DECLARE
  v_capacity INTEGER;
  v_min_occ INTEGER;
  v_is_active BOOLEAN;
BEGIN
  SELECT capacity, min_occupancy, is_active
  INTO v_capacity, v_min_occ, v_is_active
  FROM resources WHERE resource_id = NEW.resource_id;

  IF NOT v_is_active THEN
    RAISE EXCEPTION 'Resource is decommissioned and cannot be reserved.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.expected_attendees > v_capacity THEN
    RAISE EXCEPTION 'Expected attendees (%) exceeds facility capacity (%).',
      NEW.expected_attendees, v_capacity
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_min_occ IS NOT NULL AND NEW.expected_attendees < v_min_occ THEN
    RAISE EXCEPTION 'Expected attendees (%) is below mandatory seminar minimum (%).',
      NEW.expected_attendees, v_min_occ
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
```

### 4.3 Immutability and State Transition Enforcement
* **Slot Immutability:** `prevent_reservation_slot_change()` rejects any `UPDATE` targeting `start_time`, `end_time`, or `resource_id`. Bookings must be cancelled and re-created to preserve audit trails.
* **Legal State Transitions:** `validate_reservation_status()` enforces a finite state machine:
  $$\text{confirmed} \to \text{cancelled} \quad (\text{Valid})$$
  $$\text{cancelled} \to \text{confirmed} \quad (\textbf{Rejected with exception})$$

