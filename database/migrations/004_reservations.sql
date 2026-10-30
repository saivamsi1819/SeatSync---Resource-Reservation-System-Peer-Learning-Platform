-- ============================================================================
-- 004_reservations.sql
-- The core booking table and its integrity rules.
--
-- DBMS concepts demonstrated here:
--   * Domain constraints (weekend, duration, fees, attendance)
--   * GiST exclusion constraint with a padded range (concurrency safety)
--   * BEFORE triggers for cross-table validation (capacity, seminar minimum,
--     maintenance overlap)
--   * State-machine enforcement for status transitions
--   * Immutability of booked time slots (no overruns / extensions)
-- ============================================================================

CREATE TYPE reservation_status AS ENUM ('pending', 'confirmed', 'cancelled', 'completed');
CREATE TYPE reservation_purpose AS ENUM ('event', 'workshop', 'club_activity', 'class', 'other');

CREATE TABLE reservations (
    reservation_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id             BIGINT NOT NULL REFERENCES users(user_id),
    resource_id         BIGINT NOT NULL REFERENCES resources(resource_id),
    title               VARCHAR(160) NOT NULL,
    description         TEXT         NOT NULL,
    purpose             reservation_purpose NOT NULL,
    expected_attendees  INTEGER      NOT NULL,
    start_time          TIMESTAMPTZ  NOT NULL,
    end_time            TIMESTAMPTZ  NOT NULL,
    -- Internal: end_time + 15-minute changeover. Maintained by trigger because
    -- `timestamptz + interval` is not IMMUTABLE and therefore cannot appear in
    -- an exclusion-constraint index expression directly.
    buffer_end          TIMESTAMPTZ  NOT NULL,
    status              reservation_status NOT NULL DEFAULT 'confirmed',

    has_entry_fee       BOOLEAN      NOT NULL DEFAULT FALSE,
    entry_fee_amount    NUMERIC(10, 2),
    entry_fee_details   VARCHAR(300),
    is_credit_bearing   BOOLEAN      NOT NULL DEFAULT FALSE,

    cancellation_reason TEXT,
    cancelled_by        BIGINT REFERENCES users(user_id),
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT reservation_time_order CHECK (end_time > start_time),
    CONSTRAINT reservation_duration
        CHECK (end_time - start_time BETWEEN INTERVAL '30 minutes' AND INTERVAL '8 hours'),

    -- Weekend-only rule, evaluated in IST, on both ends of the booking.
    -- `end_time - 1 second` lets a Sunday 22:00-24:00 booking end at midnight.
    CONSTRAINT reservation_weekend_start CHECK (
        EXTRACT(ISODOW FROM (start_time AT TIME ZONE 'Asia/Kolkata')) IN (6, 7)
    ),
    CONSTRAINT reservation_weekend_end CHECK (
        EXTRACT(ISODOW FROM ((end_time - INTERVAL '1 second') AT TIME ZONE 'Asia/Kolkata')) IN (6, 7)
    ),

    CONSTRAINT reservation_attendees_positive CHECK (expected_attendees > 0),
    CONSTRAINT reservation_description_present CHECK (length(trim(description)) >= 20),
    CONSTRAINT reservation_fee_consistent CHECK (
        (has_entry_fee = FALSE AND entry_fee_amount IS NULL)
        OR (has_entry_fee = TRUE AND entry_fee_amount > 0)
    ),
    -- Credit-bearing events must disclose their fee position (may be "No fee").
    CONSTRAINT reservation_credit_fee_disclosed CHECK (
        is_credit_bearing = FALSE
        OR (entry_fee_details IS NOT NULL AND length(trim(entry_fee_details)) >= 3)
    ),
    CONSTRAINT reservation_cancellation_reason CHECK (
        status <> 'cancelled' OR (cancellation_reason IS NOT NULL AND length(trim(cancellation_reason)) >= 3)
    ),

    -- The 15-minute changeover is encoded by padding the END of the occupied
    -- range by 15 minutes. A booking 10:00-12:00 blocks the room until 12:15.
    CONSTRAINT no_overlapping_reservations EXCLUDE USING gist (
        resource_id WITH =,
        tstzrange(start_time, buffer_end, '[)') WITH &&
    ) WHERE (status IN ('pending', 'confirmed'))
);

CREATE INDEX reservations_user_start_idx ON reservations (user_id, start_time DESC);
CREATE INDEX reservations_resource_start_idx ON reservations (resource_id, start_time);
CREATE INDEX reservations_active_range_idx
    ON reservations (resource_id, start_time, end_time)
    WHERE status IN ('pending', 'confirmed');
CREATE INDEX reservations_status_idx ON reservations (status, created_at DESC);

CREATE TRIGGER trg_reservations_updated_at
    BEFORE UPDATE ON reservations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Keeps buffer_end consistent. Runs before validation and immutability triggers
-- (trigger names execute in alphabetical order).
CREATE OR REPLACE FUNCTION set_reservation_buffer()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.buffer_end := NEW.end_time + INTERVAL '15 minutes';
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_reservation_buffer
    BEFORE INSERT OR UPDATE ON reservations
    FOR EACH ROW EXECUTE FUNCTION set_reservation_buffer();

COMMENT ON COLUMN reservations.buffer_end IS
    'Internal changeover boundary: end_time + 15 minutes. Used by the GiST exclusion constraint.';

-- ----------------------------------------------------------------------------
-- Validate cross-table booking rules that a CHECK constraint cannot express.
-- ----------------------------------------------------------------------------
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
    -- Cancelled/completed rows are historical; rules apply only to live bookings.
    IF NEW.status NOT IN ('pending', 'confirmed') THEN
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

CREATE TRIGGER trg_validate_reservation
    BEFORE INSERT OR UPDATE OF resource_id, start_time, end_time, expected_attendees, status
    ON reservations
    FOR EACH ROW EXECUTE FUNCTION validate_reservation();

-- ----------------------------------------------------------------------------
-- A booked slot is immutable. Organizers cannot extend a reservation; they
-- cancel and create a new one. This protects the changeover guarantee.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION prevent_reservation_slot_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF (NEW.resource_id, NEW.start_time, NEW.end_time)
       IS DISTINCT FROM (OLD.resource_id, OLD.start_time, OLD.end_time) THEN
        RAISE EXCEPTION 'A reservation slot cannot be moved or extended. Cancel and rebook.'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_reservation_slot_immutable
    BEFORE UPDATE ON reservations
    FOR EACH ROW EXECUTE FUNCTION prevent_reservation_slot_change();

-- ----------------------------------------------------------------------------
-- Enforce the legal status state machine inside the database.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION validate_reservation_status()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = OLD.status THEN
        RETURN NEW;
    END IF;

    IF NOT (
        (OLD.status = 'pending'   AND NEW.status IN ('confirmed', 'cancelled'))
        OR (OLD.status = 'confirmed' AND NEW.status IN ('cancelled', 'completed'))
    ) THEN
        RAISE EXCEPTION 'Illegal reservation transition: % -> %.', OLD.status, NEW.status
            USING ERRCODE = '23514';
    END IF;

    IF NEW.status = 'cancelled' THEN
        NEW.cancelled_by := COALESCE(NEW.cancelled_by, OLD.user_id);
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_reservation_status_machine
    BEFORE UPDATE OF status ON reservations
    FOR EACH ROW EXECUTE FUNCTION validate_reservation_status();
