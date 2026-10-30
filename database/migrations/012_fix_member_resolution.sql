-- ============================================================================
-- 012_fix_member_resolution.sql
--
-- Migration 011 resolved user_id -> member name but did not copy the canonical
-- roll_number into NEW, so inserts that supplied only user_id failed the
-- NOT NULL constraint. This replaces the function with the corrected version.
-- ============================================================================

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

        IF NEW.roll_number IS NOT NULL AND NEW.roll_number <> v_roll THEN
            RAISE EXCEPTION 'Roll number % does not belong to user %.',
                NEW.roll_number, NEW.user_id
                USING ERRCODE = '23514';
        END IF;

        NEW.roll_number := v_roll;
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
