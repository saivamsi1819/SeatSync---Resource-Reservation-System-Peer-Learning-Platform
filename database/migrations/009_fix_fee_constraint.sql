-- ============================================================================
-- 009_fix_fee_constraint.sql
--
-- The original CHECK used `entry_fee_amount > 0`, which evaluates to UNKNOWN
-- when the amount is NULL. PostgreSQL accepts a CHECK whose result is UNKNOWN,
-- so `has_entry_fee = TRUE` with a NULL amount slipped through.
--
-- This is a deliberate teaching example of SQL three-valued logic: a CHECK only
-- rejects rows when it evaluates to FALSE, not when it evaluates to UNKNOWN.
-- ============================================================================

ALTER TABLE reservations
    DROP CONSTRAINT reservation_fee_consistent;

ALTER TABLE reservations
    ADD CONSTRAINT reservation_fee_consistent CHECK (
        (has_entry_fee = FALSE AND entry_fee_amount IS NULL)
        OR (
            has_entry_fee = TRUE
            AND entry_fee_amount IS NOT NULL
            AND entry_fee_amount > 0
        )
    );
