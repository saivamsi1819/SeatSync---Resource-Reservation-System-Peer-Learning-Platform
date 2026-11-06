-- ============================================================================
-- 017_virtual_wallet_payments.sql
--
-- Phase 8: Virtual Campus Wallet & Payment System
--
-- DBMS concepts demonstrated:
--   * Dedicated wallets entity with balance constraint (balance_paise >= 0)
--   * Automatic atomic wallet creation via trigger on users
--   * Temporary reservation holds with expiration (hold_expires_at)
--   * GiST exclusion constraint incorporating 'payment_hold'
--   * Universal fee ledger (fee_transactions) supporting registrations & reservations
--   * Idempotent payment tracking and atomic balance transfers
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Virtual Wallets Table & Triggers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wallets (
    user_id       BIGINT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    balance_paise BIGINT NOT NULL DEFAULT 200000,
    pin_hash      VARCHAR(255),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT wallet_balance_nonnegative CHECK (balance_paise >= 0)
);

CREATE TRIGGER trg_wallets_updated_at
    BEFORE UPDATE ON wallets
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Automatically initialize a wallet with ₹2,000 (200,000 paise) for every new student
CREATE OR REPLACE FUNCTION create_user_wallet()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO wallets (user_id, balance_paise)
    VALUES (NEW.user_id, 200000)
    ON CONFLICT (user_id) DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_create_wallet ON users;
CREATE TRIGGER trg_users_create_wallet
    AFTER INSERT ON users
    FOR EACH ROW EXECUTE FUNCTION create_user_wallet();

-- Backfill wallets for any existing users
INSERT INTO wallets (user_id, balance_paise)
SELECT user_id, 200000 FROM users
ON CONFLICT (user_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. Reservation Holds & GiST Exclusion Constraint Update
-- ----------------------------------------------------------------------------
ALTER TABLE reservations
    ADD COLUMN IF NOT EXISTS hold_expires_at TIMESTAMPTZ;

ALTER TABLE reservations DROP CONSTRAINT IF EXISTS reservation_hold_consistency;
ALTER TABLE reservations
    ADD CONSTRAINT reservation_hold_consistency CHECK (
        (status = 'payment_hold' AND hold_expires_at IS NOT NULL)
        OR (status <> 'payment_hold')
    );

-- Update GiST exclusion constraint to include 'payment_hold'
ALTER TABLE reservations DROP CONSTRAINT IF EXISTS no_overlapping_reservations;
ALTER TABLE reservations ADD CONSTRAINT no_overlapping_reservations EXCLUDE USING gist (
    resource_id WITH =,
    tstzrange(start_time, buffer_end, '[)') WITH &&
) WHERE (status IN ('pending', 'confirmed', 'payment_hold'));

DROP INDEX IF EXISTS reservations_active_range_idx;
CREATE INDEX reservations_active_range_idx
    ON reservations (resource_id, start_time, end_time)
    WHERE status IN ('pending', 'confirmed', 'payment_hold');

-- Update validation trigger function to include 'payment_hold'
CREATE OR REPLACE FUNCTION validate_reservation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_capacity       INTEGER;
    v_min_occupancy  INTEGER;
    v_kind           resource_kind;
    v_active         BOOLEAN;
    v_maintenance    BOOLEAN;
BEGIN
    IF NEW.status NOT IN ('pending', 'confirmed', 'payment_hold') THEN
        RETURN NEW;
    END IF;

    SELECT capacity, min_occupancy, kind, is_active
      INTO v_capacity, v_min_occupancy, v_kind, v_active
      FROM resources
     WHERE resource_id = NEW.resource_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Resource % does not exist.', NEW.resource_id
            USING ERRCODE = '23503';
    END IF;

    IF NOT v_active THEN
        RAISE EXCEPTION 'Resource is inactive and cannot be booked.'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.expected_attendees > v_capacity THEN
        RAISE EXCEPTION 'Expected attendance (%) exceeds room capacity (%).',
            NEW.expected_attendees, v_capacity
            USING ERRCODE = '23514';
    END IF;

    IF v_kind = 'seminar_hall' AND NEW.expected_attendees < v_min_occupancy THEN
        RAISE EXCEPTION 'Seminar hall requires at least % attendees (got %).',
            v_min_occupancy, NEW.expected_attendees
            USING ERRCODE = '23514';
    END IF;

    SELECT EXISTS (
        SELECT 1
          FROM resource_maintenance m
         WHERE m.resource_id = NEW.resource_id
           AND m.start_time < NEW.end_time
           AND m.end_time > NEW.start_time
    ) INTO v_maintenance;

    IF v_maintenance THEN
        RAISE EXCEPTION 'Resource is under maintenance during the requested slot.'
            USING ERRCODE = '23P01';
    END IF;

    RETURN NEW;
END;
$$;

-- Update legal state machine transitions for reservations
CREATE OR REPLACE FUNCTION validate_reservation_status()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = OLD.status THEN
        RETURN NEW;
    END IF;

    IF NOT (
        (OLD.status = 'pending'      AND NEW.status IN ('confirmed', 'cancelled'))
        OR (OLD.status = 'payment_hold' AND NEW.status IN ('confirmed', 'cancelled'))
        OR (OLD.status = 'confirmed'    AND NEW.status IN ('cancelled', 'completed'))
    ) THEN
        RAISE EXCEPTION 'Illegal reservation transition: % -> %.', OLD.status, NEW.status
            USING ERRCODE = '23514';
    END IF;

    IF NEW.status = 'cancelled' THEN
        NEW.cancelled_by := COALESCE(NEW.cancelled_by, OLD.user_id);
    END IF;

    IF NEW.status = 'confirmed' AND OLD.status = 'payment_hold' THEN
        NEW.hold_expires_at := NULL;
    END IF;

    RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Extend Fee Transactions to Support Reservations
-- ----------------------------------------------------------------------------
ALTER TABLE fee_transactions ALTER COLUMN registration_id DROP NOT NULL;

ALTER TABLE fee_transactions
    ADD COLUMN IF NOT EXISTS reservation_id BIGINT REFERENCES reservations(reservation_id);

ALTER TABLE fee_transactions DROP CONSTRAINT IF EXISTS fee_transactions_target_check;
ALTER TABLE fee_transactions ADD CONSTRAINT fee_transactions_target_check
    CHECK (
        (registration_id IS NOT NULL AND reservation_id IS NULL)
        OR (registration_id IS NULL AND reservation_id IS NOT NULL)
    );

DROP INDEX IF EXISTS fee_transactions_one_success_per_kind;
DROP INDEX IF EXISTS fee_transactions_one_success_per_registration;
DROP INDEX IF EXISTS fee_transactions_one_success_per_reservation;

CREATE UNIQUE INDEX fee_transactions_one_success_per_registration
    ON fee_transactions (registration_id, kind)
    WHERE status = 'succeeded' AND registration_id IS NOT NULL;

CREATE UNIQUE INDEX fee_transactions_one_success_per_reservation
    ON fee_transactions (reservation_id, kind)
    WHERE status = 'succeeded' AND reservation_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS fee_transactions_reservation_idx
    ON fee_transactions (reservation_id, created_at DESC)
    WHERE reservation_id IS NOT NULL;

-- Universal fee transaction validation trigger function
CREATE OR REPLACE FUNCTION validate_fee_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_amount      BIGINT;
    v_leader      BIGINT;
    v_role        VARCHAR(10);
    v_parent      RECORD;
    v_res_amount  NUMERIC(10, 2);
    v_res_has_fee BOOLEAN;
    v_res_user    BIGINT;
BEGIN
    SELECT role INTO v_role FROM users WHERE user_id = NEW.payer_user_id;

    IF NEW.registration_id IS NOT NULL THEN
        SELECT amount_paise, leader_user_id
          INTO v_amount, v_leader
          FROM event_registrations
         WHERE registration_id = NEW.registration_id
         FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Registration % does not exist.', NEW.registration_id
                USING ERRCODE = '23503';
        END IF;

        IF NEW.payer_user_id <> v_leader AND v_role <> 'admin' THEN
            RAISE EXCEPTION 'Only the registration leader or an admin may pay for this registration.'
                USING ERRCODE = '23514';
        END IF;

        IF TG_OP = 'INSERT' THEN
            IF NEW.status <> 'initiated' THEN
                RAISE EXCEPTION 'A fee transaction must start in initiated state.'
                    USING ERRCODE = '23514';
            END IF;

            IF NEW.kind = 'charge' THEN
                IF v_amount = 0 THEN
                    RAISE EXCEPTION 'This registration has no entry fee.'
                        USING ERRCODE = '23514';
                END IF;
                IF NEW.amount_paise <> v_amount THEN
                    RAISE EXCEPTION 'Charge amount (%) does not match registration amount (%).',
                        NEW.amount_paise, v_amount
                        USING ERRCODE = '23514';
                END IF;
            ELSE
                SELECT kind, status, amount_paise, registration_id
                  INTO v_parent
                  FROM fee_transactions
                 WHERE transaction_id = NEW.parent_transaction_id;

                IF NOT FOUND
                   OR v_parent.kind <> 'charge'
                   OR v_parent.status <> 'succeeded'
                   OR v_parent.registration_id <> NEW.registration_id THEN
                    RAISE EXCEPTION 'A refund must reference a successful charge for the same registration.'
                        USING ERRCODE = '23514';
                END IF;

                IF NEW.amount_paise > v_parent.amount_paise THEN
                    RAISE EXCEPTION 'Refund (%) cannot exceed the original charge (%).',
                        NEW.amount_paise, v_parent.amount_paise
                        USING ERRCODE = '23514';
                END IF;
            END IF;
        END IF;
    ELSIF NEW.reservation_id IS NOT NULL THEN
        SELECT user_id, has_entry_fee, entry_fee_amount
          INTO v_res_user, v_res_has_fee, v_res_amount
          FROM reservations
         WHERE reservation_id = NEW.reservation_id
         FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Reservation % does not exist.', NEW.reservation_id
                USING ERRCODE = '23503';
        END IF;

        IF NEW.payer_user_id <> v_res_user AND v_role <> 'admin' THEN
            RAISE EXCEPTION 'Only the reservation owner or an admin may pay for this reservation.'
                USING ERRCODE = '23514';
        END IF;

        IF TG_OP = 'INSERT' THEN
            IF NEW.status <> 'initiated' THEN
                RAISE EXCEPTION 'A fee transaction must start in initiated state.'
                    USING ERRCODE = '23514';
            END IF;

            IF NEW.kind = 'charge' THEN
                IF NOT v_res_has_fee OR v_res_amount IS NULL OR v_res_amount <= 0 THEN
                    RAISE EXCEPTION 'This reservation has no fee.'
                        USING ERRCODE = '23514';
                END IF;
                v_amount := (ROUND(v_res_amount * 100))::BIGINT;
                IF NEW.amount_paise <> v_amount THEN
                    RAISE EXCEPTION 'Charge amount (%) does not match reservation amount (%).',
                        NEW.amount_paise, v_amount
                        USING ERRCODE = '23514';
                END IF;
            ELSE
                SELECT kind, status, amount_paise, reservation_id
                  INTO v_parent
                  FROM fee_transactions
                 WHERE transaction_id = NEW.parent_transaction_id;

                IF NOT FOUND
                   OR v_parent.kind <> 'charge'
                   OR v_parent.status <> 'succeeded'
                   OR v_parent.reservation_id <> NEW.reservation_id THEN
                    RAISE EXCEPTION 'A refund must reference a successful charge for the same reservation.'
                        USING ERRCODE = '23514';
                END IF;

                IF NEW.amount_paise > v_parent.amount_paise THEN
                    RAISE EXCEPTION 'Refund (%) cannot exceed the original charge (%).',
                        NEW.amount_paise, v_parent.amount_paise
                        USING ERRCODE = '23514';
                END IF;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- Trigger for fee outcome applied when a transaction settles
CREATE OR REPLACE FUNCTION apply_fee_transaction_outcome()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = 'succeeded' AND NEW.kind = 'charge' THEN
        IF NEW.registration_id IS NOT NULL THEN
            UPDATE event_registrations
               SET status = 'confirmed'
             WHERE registration_id = NEW.registration_id
               AND status = 'pending_payment';
        ELSIF NEW.reservation_id IS NOT NULL THEN
            UPDATE reservations
               SET status = 'confirmed',
                   hold_expires_at = NULL
             WHERE reservation_id = NEW.reservation_id
               AND status = 'payment_hold';
        END IF;
    ELSIF NEW.status = 'succeeded' AND NEW.kind = 'refund' THEN
        IF NEW.registration_id IS NOT NULL THEN
            UPDATE event_registrations
               SET status = 'refunded'
             WHERE registration_id = NEW.registration_id
               AND status IN ('confirmed', 'cancelled');
        ELSIF NEW.reservation_id IS NOT NULL THEN
            UPDATE reservations
               SET status = 'cancelled',
                   cancellation_reason = 'Reservation refunded'
             WHERE reservation_id = NEW.reservation_id
               AND status IN ('confirmed', 'payment_hold');
        END IF;
    ELSIF NEW.status = 'failed' AND NEW.kind = 'charge' THEN
        IF NEW.registration_id IS NOT NULL THEN
            UPDATE event_registrations
               SET status = 'cancelled'
             WHERE registration_id = NEW.registration_id
               AND status = 'pending_payment';
        ELSIF NEW.reservation_id IS NOT NULL THEN
            UPDATE reservations
               SET status = 'cancelled',
                   cancellation_reason = COALESCE(NEW.failure_reason, 'Payment failed or hold expired')
             WHERE reservation_id = NEW.reservation_id
               AND status = 'payment_hold';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- Update v_fee_ledger view
DROP VIEW IF EXISTS v_fee_ledger;
CREATE VIEW v_fee_ledger AS
SELECT
    t.transaction_id,
    t.registration_id,
    t.reservation_id,
    t.payer_user_id,
    payer.full_name AS payer_name,
    t.kind,
    t.amount_paise,
    (t.amount_paise / 100.0)::numeric(10, 2) AS amount_inr,
    t.status,
    t.idempotency_key,
    t.provider_reference,
    reg.status AS registration_status,
    res.status AS reservation_status,
    t.created_at,
    t.settled_at
FROM fee_transactions t
JOIN users payer ON payer.user_id = t.payer_user_id
LEFT JOIN event_registrations reg ON reg.registration_id = t.registration_id
LEFT JOIN reservations res ON res.reservation_id = t.reservation_id;

