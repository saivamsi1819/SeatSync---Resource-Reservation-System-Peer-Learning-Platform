-- ============================================================================
-- 011_pending_team_members.sql
--
-- Team members no longer need a SeatSync account before being added. A leader
-- may register a teammate by roll number plus a typed name. When that student
-- later creates an account, a trigger links the pending membership row.
--
-- This is a real-world pattern: an invitation by institutional identifier,
-- resolved to an account when one exists.
-- ============================================================================

-- Replace the composite primary key with a surrogate key so user_id can be NULL.
ALTER TABLE registration_members DROP CONSTRAINT registration_members_pkey;
ALTER TABLE registration_members
    ADD COLUMN member_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY;

ALTER TABLE registration_members
    ADD COLUMN member_name VARCHAR(120),
    ADD COLUMN roll_number VARCHAR(12);

-- Backfill from existing accounts (there are no rows in a clean DB, but a
-- migration must be correct for any database it is applied to).
UPDATE registration_members rm
   SET roll_number = u.roll_number,
       member_name = u.full_name
  FROM users u
 WHERE u.user_id = rm.user_id;

ALTER TABLE registration_members
    ALTER COLUMN roll_number SET NOT NULL,
    ALTER COLUMN member_name SET NOT NULL,
    ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE registration_members
    ADD CONSTRAINT registration_members_roll_format CHECK (
        roll_number ~ '^[125][0-9]{2}(cs|ec|me|ad)[0-9]{4}$'
    );

CREATE UNIQUE INDEX registration_members_roll_unique
    ON registration_members (registration_id, roll_number);

CREATE UNIQUE INDEX registration_members_user_unique
    ON registration_members (registration_id, user_id)
    WHERE user_id IS NOT NULL;

COMMENT ON COLUMN registration_members.user_id IS
    'NULL until the invited student creates an account; linked by roll number.';
COMMENT ON COLUMN registration_members.roll_number IS
    'Institutional identity; always present.';

-- Resolve an account when one exists, otherwise keep the typed name.
CREATE OR REPLACE FUNCTION resolve_registration_member()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_user_id BIGINT;
    v_name    VARCHAR(120);
    v_roll    VARCHAR(12);
BEGIN
    NEW.roll_number := lower(trim(NEW.roll_number));

    IF NEW.user_id IS NOT NULL THEN
        SELECT full_name, roll_number
          INTO v_name, v_roll
          FROM users
         WHERE user_id = NEW.user_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'User % does not exist.', NEW.user_id
                USING ERRCODE = '23503';
        END IF;

        IF NEW.roll_number <> v_roll THEN
            RAISE EXCEPTION 'Roll number % does not belong to user %.',
                NEW.roll_number, NEW.user_id
                USING ERRCODE = '23514';
        END IF;

        NEW.member_name := COALESCE(NULLIF(trim(NEW.member_name), ''), v_name);
    ELSE
        -- If the student already has an account, link it automatically.
        SELECT user_id, full_name
          INTO v_user_id, v_name
          FROM users
         WHERE roll_number = NEW.roll_number;

        IF FOUND THEN
            NEW.user_id := v_user_id;
            NEW.member_name := COALESCE(NULLIF(trim(NEW.member_name), ''), v_name);
        END IF;
    END IF;

    IF NEW.member_name IS NULL OR length(trim(NEW.member_name)) < 2 THEN
        RAISE EXCEPTION 'A member name is required when the student has no account yet.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_resolve_registration_member
    BEFORE INSERT OR UPDATE OF user_id, roll_number, member_name
    ON registration_members
    FOR EACH ROW EXECUTE FUNCTION resolve_registration_member();

-- When a new student registers, attach any pending team memberships with the
-- same roll number.
CREATE OR REPLACE FUNCTION link_pending_registration_members()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE registration_members
       SET user_id = NEW.user_id
     WHERE roll_number = NEW.roll_number
       AND user_id IS NULL;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_link_pending_registration_members
    AFTER INSERT ON users
    FOR EACH ROW EXECUTE FUNCTION link_pending_registration_members();
