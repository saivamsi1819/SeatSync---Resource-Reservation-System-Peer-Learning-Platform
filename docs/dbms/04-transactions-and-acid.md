# DBMS Documentation 04: Transactions, ACID Implementation, and the Fee Ledger

This document details the practical implementation of ACID properties, atomic multi-statement operations, idempotency guarantees, and append-only ledgers in **SeatSync**.

---

## 1. Centralized Transaction Wrapper (`withTransaction`)

In SeatSync, database operations requiring multi-statement atomicity use the centralized `withTransaction` pattern located in `backend/src/config/db.js`:

```javascript
async function withTransaction(callback) {
  const client = await pool.connect();
  let retries = 3;
  while (retries > 0) {
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      // Retry on deadlock (40P01) or serialization failure (40001)
      if ((err.code === '40P01' || err.code === '40001') && retries > 1) {
        retries -= 1;
        await new Promise((res) => setTimeout(res, 50 * Math.pow(2, 3 - retries)));
        continue;
      }
      throw err;
    } finally {
      client.release();
    }
  }
}
```

### Architectural Guarantees:
1. **Explicit Rollback:** If any statement in the business logic throws an error, the database issues an immediate `ROLLBACK`, cleaning up any intermediate dirty rows.
2. **Transient Error Resilience:** Automatically detects PostgreSQL serialization failures and deadlocks (`40001` and `40P01`) and retries the atomic block with exponential backoff.
3. **No Connection Leaks:** The `finally` block guarantees that the PostgreSQL client connection is returned to the pool under all failure modes.

---

## 2. Multi-Statement Atomic Workflows

### 2.1 The Room Reservation Workflow
When a student reserves a facility, three discrete database actions must execute atomically:
1. **Insert Reservation:** Evaluates CHECK constraints, triggers, and the GiST exclusion constraint.
2. **Generate Notification:** Inserts a notification record into `notifications` for the student.
3. **Write Audit Trail:** Inserts an immutable row into `audit_logs` detailing the reservation actor, entity, and timestamp.

*Demonstration of Atomicity:* If the audit log insert fails, the entire transaction rolls back; no orphan reservation exists in the database.

---

## 3. The Financial Fee Ledger Architecture

To model real-world institutional transactions, SeatSync implements a ledger-based accounting system in migrations `009` and `010`.

### 3.1 Integer Paise Representation
* **Floating-Point Hazard:** Storing currency as `FLOAT` or `DOUBLE PRECISION` causes rounding inaccuracies due to IEEE-754 binary representation (e.g., `0.1 + 0.2 = 0.30000000000000004`).
* **The SeatSync Standard:** Currency is stored strictly as integer **paise** ($1 \text{ INR} = 100 \text{ paise}$).
  ```sql
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0)
  ```

### 3.2 Idempotency Key Design
In distributed systems, network timeouts can cause clients to retry a payment request even if the server processed the previous attempt. To prevent duplicate charges:
```sql
CREATE TABLE fee_transactions (
  transaction_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  registration_id BIGINT NOT NULL REFERENCES event_registrations(registration_id),
  idempotency_key VARCHAR(128) NOT NULL,
  amount_paise INTEGER NOT NULL,
  status fee_transaction_status NOT NULL DEFAULT 'initiated',
  ...
);

CREATE UNIQUE INDEX fee_transactions_idempotency_key_idx
ON fee_transactions(idempotency_key);
```
If a client submits the same `idempotency_key` twice, the second attempt is rejected immediately by unique constraint violation (`23505`), preventing duplicate debiting.

### 3.3 State Machine for Payments
A payment transaction transitions through a strict, unidirectional state machine:
$$\text{initiated} \longrightarrow \begin{cases} \text{succeeded} \\ \text{failed} \end{cases}$$
Once settled (`succeeded` or `failed`), a database trigger forbids any further status mutation. A refund creates a new distinct ledger row referencing the original transaction.

---

## 4. Append-Only Audit Retention (7-Day Minimum Rule)

### 4.1 Tamper-Proof Audit Trigger
```sql
CREATE OR REPLACE FUNCTION fn_prevent_audit_tampering()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Audit logs are strictly append-only. UPDATE is forbidden.'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
```

### 4.2 Enforced Retention Window
A purge function allows cleaning old event data only if it is strictly older than 7 days:
```sql
CREATE OR REPLACE FUNCTION purge_fee_events_older_than(p_days INTEGER)
RETURNS INTEGER AS $$
BEGIN
  IF p_days < 7 THEN
    RAISE EXCEPTION 'Retention policy violation: fee logs must be retained for at least 7 days.'
      USING ERRCODE = 'check_violation';
  END IF;

  DELETE FROM fee_transaction_events
  WHERE created_at < NOW() - (p_days || ' days')::INTERVAL;

  RETURN 1;
END;
$$ LANGUAGE plpgsql;
```
Attempts to purge logs newer than 7 days raise an immediate exception, providing audit compliance and non-repudiation.

