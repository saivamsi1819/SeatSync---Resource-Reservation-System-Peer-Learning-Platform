-- ============================================================================
-- 010_fees_teams_payments.sql
--
-- Refines reservation rules and adds the event-registration / entry-fee
-- subsystem:
--   * maximum duration changed from 8 hours to 4 hours
--   * individual vs team participation, with team size limits
--   * entry fee must be explicitly described whenever charged
--   * fee ledger with idempotency keys, state machine, automatic event log,
--     and a retention policy of at least seven days
--
-- Money is stored in paise (integer) to avoid floating-point errors.
-- ============================================================================

CREATE TYPE participation_mode AS ENUM ('individual', 'team');
CREATE TYPE fee_basis AS ENUM ('per_person', 'per_team');
CREATE TYPE registration_status AS ENUM ('pending_payment', 'confirmed', 'cancelled', 'refunded');
CREATE TYPE fee_transaction_kind AS ENUM ('charge', 'refund');
CREATE TYPE fee_transaction_status AS ENUM ('initiated', 'succeeded', 'failed');

-- ----------------------------------------------------------------------------
-- 1. Reservation refinements
-- ----------------------------------------------------------------------------
ALTER TABLE reservations DROP CONSTRAINT reservation_duration;
ALTER TABLE reservations
    ADD CONSTRAINT reservation_duration
    CHECK (end_time - start_time BETWEEN INTERVAL '30 minutes' AND INTERVAL '4 hours');

ALTER TABLE reservations
    ADD COLUMN participation_mode participation_mode NOT NULL DEFAULT 'individual',
    ADD COLUMN max_team_size INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN fee_basis fee_basis NOT NULL DEFAULT 'per_person';

ALTER TABLE reservations
    ADD CONSTRAINT reservation_team_rules CHECK (
        (participation_mode = 'individual' AND max_team_size = 1 AND fee_basis = 'per_person')
        OR (participation_mode = 'team' AND max_team_size BETWEEN 2 AND 20)
    );

-- If a fee is charged, the organizer must say what it is for.
ALTER TABLE reservations
    ADD CONSTRAINT reservation_fee_details_required CHECK (
        has_entry_fee = FALSE
        OR (entry_fee_details IS NOT NULL AND length(trim(entry_fee_details)) >= 5)
    );

COMMENT ON COLUMN reservations.participation_mode IS
    'Whether attendees register individually or as a team.';
COMMENT ON COLUMN reservations.max_team_size IS
    'Upper bound for a team registration on this event.';
COMMENT ON COLUMN reservations.fee_basis IS
    'per_person: fee x team size; per_team: flat fee per registration.';

-- ----------------------------------------------------------------------------
-- 2. Event registrations
-- ----------------------------------------------------------------------------
CREATE TABLE event_registrations (
    registration_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reservation_id    BIGINT NOT NULL REFERENCES reservations(reservation_id),
    leader_user_id    BIGINT NOT NULL REFERENCES users(user_id),
    participation_mode participation_mode NOT NULL,
    team_name         VARCHAR(100),
    team_size         INTEGER NOT NULL DEFAULT 1,
    -- Price snapshot at registration time, in paise. Never recomputed later.
    amount_paise      BIGINT NOT NULL DEFAULT 0,
    status            registration_status NOT NULL DEFAULT 'pending_payment',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT event_registrations_one_per_leader UNIQUE (reservation_id, leader_user_id),
    CONSTRAINT event_registrations_team_fields CHECK (
        (participation_mode = 'individual' AND team_size = 1 AND team_name IS NULL)
        OR (
            participation_mode = 'team'
            AND team_size BETWEEN 2 AND 20
            AND team_name IS NOT NULL
            AND length(trim(team_name)) >= 2
        )
    ),
    CONSTRAINT event_registrations_amount_nonnegative CHECK (amount_paise >= 0)
);

CREATE INDEX event_registrations_event_idx
    ON event_registrations (reservation_id, status);
CREATE INDEX event_registrations_leader_idx
    ON event_registrations (leader_user_id, created_at DESC);

CREATE TRIGGER trg_event_registrations_updated_at
    BEFORE UPDATE ON event_registrations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE registration_members (
    registration_id BIGINT NOT NULL REFERENCES event_registrations(registration_id) ON DELETE CASCADE,
    user_id         BIGINT NOT NULL REFERENCES users(user_id),
    is_leader       BOOLEAN NOT NULL DEFAULT FALSE,
    added_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (registration_id, user_id)
);

CREATE UNIQUE INDEX registration_members_one_leader
    ON registration_members (registration_id)
    WHERE is_leader;

-- ----------------------------------------------------------------------------
-- 3. Fee transactions (the ledger)
-- ----------------------------------------------------------------------------
CREATE TABLE fee_transactions (
    transaction_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    registration_id      BIGINT NOT NULL REFERENCES event_registrations(registration_id),
    payer_user_id        BIGINT NOT NULL REFERENCES users(user_id),
    kind                 fee_transaction_kind NOT NULL DEFAULT 'charge',
    amount_paise         BIGINT NOT NULL,
    currency             CHAR(3) NOT NULL DEFAULT 'INR',
    status               fee_transaction_status NOT NULL DEFAULT 'initiated',
    idempotency_key      VARCHAR(100) NOT NULL UNIQUE,
    provider             VARCHAR(40) NOT NULL DEFAULT 'sandbox',
    provider_reference   VARCHAR(120),
    parent_transaction_id BIGINT REFERENCES fee_transactions(transaction_id),
    failure_reason       TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    settled_at           TIMESTAMPTZ,

    CONSTRAINT fee_transactions_amount_positive CHECK (amount_paise > 0),
    CONSTRAINT fee_transactions_currency_inr CHECK (currency = 'INR'),
    CONSTRAINT fee_transactions_settled_consistency CHECK (
        (status = 'succeeded' AND settled_at IS NOT NULL)
        OR (status <> 'succeeded' AND settled_at IS NULL)
    ),
    CONSTRAINT fee_transactions_refund_parent CHECK (
        kind <> 'refund' OR parent_transaction_id IS NOT NULL
    )
);

-- A registration can have at most one successful charge and one successful refund.
CREATE UNIQUE INDEX fee_transactions_one_success_per_kind
    ON fee_transactions (registration_id, kind)
    WHERE status = 'succeeded';

CREATE INDEX fee_transactions_registration_idx
    ON fee_transactions (registration_id, created_at DESC);
CREATE INDEX fee_transactions_status_idx
    ON fee_transactions (status, created_at);

CREATE TRIGGER trg_fee_transactions_updated_at
    BEFORE UPDATE ON fee_transactions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Append-only transaction event log (retention >= 7 days)
-- ----------------------------------------------------------------------------
CREATE TABLE fee_transaction_events (
    event_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    transaction_id  BIGINT NOT NULL REFERENCES fee_transactions(transaction_id),
    event_type      VARCHAR(40) NOT NULL,
    details         JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX fee_transaction_events_tx_idx
    ON fee_transaction_events (transaction_id, created_at);
CREATE INDEX fee_transaction_events_created_idx
    ON fee_transaction_events (created_at);

-- Updates are never allowed. Deletes are allowed only through the retention
-- function, which requires at least 7 days.
CREATE OR REPLACE FUNCTION protect_fee_event_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Fee transaction events are append-only.'
        USING ERRCODE = '23514';
END;
$$;

CREATE OR REPLACE FUNCTION protect_fee_event_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF current_setting('seatsync.allow_fee_purge', TRUE) = 'on' THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Fee transaction events cannot be deleted before the retention window.'
        USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER trg_fee_events_no_update
    BEFORE UPDATE ON fee_transaction_events
    FOR EACH ROW EXECUTE FUNCTION protect_fee_event_update();

CREATE TRIGGER trg_fee_events_no_delete
    BEFORE DELETE ON fee_transaction_events
    FOR EACH ROW EXECUTE FUNCTION protect_fee_event_delete();

CREATE OR REPLACE FUNCTION purge_fee_events_older_than(p_days INTEGER)
RETURNS BIGINT
LANGUAGE plpgsql
AS $$
DECLARE
    v_deleted BIGINT;
BEGIN
    IF p_days IS NULL OR p_days < 7 THEN
        RAISE EXCEPTION 'Retention policy forbids deleting fee events younger than 7 days.';
    END IF;

    PERFORM set_config('seatsync.allow_fee_purge', 'on', TRUE);
    DELETE FROM fee_transaction_events
     WHERE created_at < NOW() - make_interval(days => p_days);
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    PERFORM set_config('seatsync.allow_fee_purge', 'off', TRUE);
    RETURN v_deleted;
END;
$$;

COMMENT ON FUNCTION purge_fee_events_older_than(INTEGER) IS
    'Deletes fee events older than p_days. p_days must be >= 7.';

-- Automatically record every transaction state change.
CREATE OR REPLACE FUNCTION log_fee_transaction_event()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO fee_transaction_events (transaction_id, event_type, details)
        VALUES (
            NEW.transaction_id,
            'initiated',
            jsonb_build_object(
                'kind', NEW.kind,
                'amount_paise', NEW.amount_paise,
                'provider', NEW.provider
            )
        );
    ELSIF NEW.status <> OLD.status THEN
        INSERT INTO fee_transaction_events (transaction_id, event_type, details)
        VALUES (
            NEW.transaction_id,
            NEW.status::text,
            jsonb_build_object(
                'kind', NEW.kind,
                'amount_paise', NEW.amount_paise,
                'provider_reference', NEW.provider_reference,
                'failure_reason', NEW.failure_reason
            )
        );
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_fee_transaction_event_log
    AFTER INSERT OR UPDATE ON fee_transactions
    FOR EACH ROW EXECUTE FUNCTION log_fee_transaction_event();

-- ----------------------------------------------------------------------------
-- 5. Validation: registration terms, capacity, amount
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION validate_registration()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_capacity    INTEGER;
    v_status      reservation_status;
    v_mode        participation_mode;
    v_max_team    INTEGER;
    v_has_fee     BOOLEAN;
    v_fee         NUMERIC(10, 2);
    v_basis       fee_basis;
    v_expected    BIGINT;
    v_taken       INTEGER;
    v_check_price BOOLEAN := FALSE;
BEGIN
    SELECT res.capacity, r.status, r.participation_mode, r.max_team_size,
           r.has_entry_fee, r.entry_fee_amount, r.fee_basis
      INTO v_capacity, v_status, v_mode, v_max_team,
           v_has_fee, v_fee, v_basis
      FROM reservations r
      JOIN resources res ON res.resource_id = r.resource_id
     WHERE r.reservation_id = NEW.reservation_id
     FOR UPDATE OF r;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Reservation % does not exist.', NEW.reservation_id
            USING ERRCODE = '23503';
    END IF;

    IF v_status <> 'confirmed' THEN
        RAISE EXCEPTION 'Registrations are only open for confirmed events.'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.participation_mode <> v_mode THEN
        RAISE EXCEPTION 'Registration mode (%) does not match the event mode (%).',
            NEW.participation_mode, v_mode
            USING ERRCODE = '23514';
    END IF;

    IF NEW.team_size > v_max_team THEN
        RAISE EXCEPTION 'Team size % exceeds the event maximum of %.',
            NEW.team_size, v_max_team
            USING ERRCODE = '23514';
    END IF;

    -- Price check only when commercial terms are being set; updates that only
    -- change status must not re-price an existing registration.
    IF TG_OP = 'INSERT' THEN
        v_check_price := TRUE;
    ELSE
        v_check_price := (
            NEW.amount_paise <> OLD.amount_paise
            OR NEW.team_size <> OLD.team_size
            OR NEW.participation_mode <> OLD.participation_mode
        );
    END IF;

    IF v_check_price THEN
        IF v_has_fee THEN
            v_expected := (ROUND(v_fee * 100))::BIGINT
                          * CASE WHEN v_basis = 'per_person' THEN NEW.team_size ELSE 1 END;
        ELSE
            v_expected := 0;
        END IF;

        IF NEW.amount_paise <> v_expected THEN
            RAISE EXCEPTION 'Registration amount (%) does not match the event price (%).',
                NEW.amount_paise, v_expected
                USING ERRCODE = '23514';
        END IF;
    END IF;    IF NEW.status IN ('pending_payment', 'confirmed') THEN
        SELECT COALESCE(SUM(team_size), 0)
          INTO v_taken
          FROM event_registrations
         WHERE reservation_id = NEW.reservation_id
           AND status IN ('pending_payment', 'confirmed')
           AND registration_id <> COALESCE(NEW.registration_id, 0);

        IF v_taken + NEW.team_size > v_capacity THEN
            RAISE EXCEPTION 'Event capacity exceeded: % of % seats taken.',
                v_taken + NEW.team_size, v_capacity
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_registration
    BEFORE INSERT OR UPDATE OF reservation_id, participation_mode, team_size, amount_paise, status
    ON event_registrations
    FOR EACH ROW EXECUTE FUNCTION validate_registration();

CREATE OR REPLACE FUNCTION validate_registration_status()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = OLD.status THEN
        RETURN NEW;
    END IF;

    IF NOT (
        (OLD.status = 'pending_payment' AND NEW.status IN ('confirmed', 'cancelled'))
        OR (OLD.status = 'confirmed' AND NEW.status IN ('cancelled', 'refunded'))
        OR (OLD.status = 'cancelled' AND NEW.status = 'refunded')
    ) THEN
        RAISE EXCEPTION 'Illegal registration transition: % -> %.', OLD.status, NEW.status
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_registration_status_machine
    BEFORE UPDATE OF status ON event_registrations
    FOR EACH ROW EXECUTE FUNCTION validate_registration_status();

CREATE OR REPLACE FUNCTION validate_team_member()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_team_size INTEGER;
    v_count     INTEGER;
BEGIN
    SELECT team_size INTO v_team_size
      FROM event_registrations
     WHERE registration_id = NEW.registration_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Registration % does not exist.', NEW.registration_id
            USING ERRCODE = '23503';
    END IF;

    SELECT COUNT(*)::int INTO v_count
      FROM registration_members
     WHERE registration_id = NEW.registration_id;

    IF v_count >= v_team_size THEN
        RAISE EXCEPTION 'Team already has the declared % member(s).', v_team_size
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_team_member
    BEFORE INSERT ON registration_members
    FOR EACH ROW EXECUTE FUNCTION validate_team_member();

-- ----------------------------------------------------------------------------
-- 6. Validation: transactions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION validate_fee_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_amount      BIGINT;
    v_leader      BIGINT;
    v_role        VARCHAR(10);
    v_parent      RECORD;
BEGIN
    SELECT amount_paise, leader_user_id
      INTO v_amount, v_leader
      FROM event_registrations
     WHERE registration_id = NEW.registration_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Registration % does not exist.', NEW.registration_id
            USING ERRCODE = '23503';
    END IF;

    SELECT role INTO v_role FROM users WHERE user_id = NEW.payer_user_id;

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

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_fee_transaction
    BEFORE INSERT OR UPDATE OF registration_id, payer_user_id, kind, amount_paise, parent_transaction_id
    ON fee_transactions
    FOR EACH ROW EXECUTE FUNCTION validate_fee_transaction();

CREATE OR REPLACE FUNCTION validate_fee_transaction_status()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = OLD.status THEN
        RETURN NEW;
    END IF;

    IF NOT (OLD.status = 'initiated' AND NEW.status IN ('succeeded', 'failed')) THEN
        RAISE EXCEPTION 'Illegal fee transaction transition: % -> %.', OLD.status, NEW.status
            USING ERRCODE = '23514';
    END IF;

    IF NEW.status = 'succeeded' AND NEW.settled_at IS NULL THEN
        NEW.settled_at := NOW();
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_fee_transaction_status_machine
    BEFORE UPDATE OF status ON fee_transactions
    FOR EACH ROW EXECUTE FUNCTION validate_fee_transaction_status();

-- Applied when a transaction settles: confirmation or release of the seat.
CREATE OR REPLACE FUNCTION apply_fee_transaction_outcome()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = 'succeeded' AND NEW.kind = 'charge' THEN
        UPDATE event_registrations
           SET status = 'confirmed'
         WHERE registration_id = NEW.registration_id
           AND status = 'pending_payment';
    ELSIF NEW.status = 'succeeded' AND NEW.kind = 'refund' THEN
        UPDATE event_registrations
           SET status = 'refunded'
         WHERE registration_id = NEW.registration_id
           AND status IN ('confirmed', 'cancelled');
    ELSIF NEW.status = 'failed' AND NEW.kind = 'charge' THEN
        -- Release the held seat; the leader may create a new registration.
        UPDATE event_registrations
           SET status = 'cancelled'
         WHERE registration_id = NEW.registration_id
           AND status = 'pending_payment';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_fee_transaction_outcome
    AFTER UPDATE OF status ON fee_transactions
    FOR EACH ROW
    WHEN (OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION apply_fee_transaction_outcome();

-- ----------------------------------------------------------------------------
-- 7. Read model for the fee ledger
-- ----------------------------------------------------------------------------
CREATE VIEW v_fee_ledger AS
SELECT
    t.transaction_id,
    t.registration_id,
    t.payer_user_id,
    payer.full_name AS payer_name,
    t.kind,
    t.amount_paise,
    (t.amount_paise / 100.0)::numeric(10, 2) AS amount_inr,
    t.status,
    t.idempotency_key,
    t.provider_reference,
    reg.status AS registration_status,
    t.created_at,
    t.settled_at
FROM fee_transactions t
JOIN users payer ON payer.user_id = t.payer_user_id
JOIN event_registrations reg ON reg.registration_id = t.registration_id;
