-- ============================================================================
-- 013_name_parts.sql
--
-- Students enter first, optional middle, and last names separately. The
-- display name is still stored as full_name for existing joins and reports,
-- and a CHECK keeps it consistent with the parts.
-- ============================================================================

ALTER TABLE users
    ADD COLUMN first_name  VARCHAR(60),
    ADD COLUMN middle_name VARCHAR(60),
    ADD COLUMN last_name   VARCHAR(60);

-- Backfill existing accounts (the admin account and any local test users).
UPDATE users
   SET first_name = split_part(full_name, ' ', 1),
       last_name  = CASE
                        WHEN full_name LIKE '% %'
                        THEN substring(full_name FROM '([^ ]+)$')
                        ELSE full_name
                    END;

UPDATE users
   SET middle_name = NULLIF(
           btrim(
               substr(
                   full_name,
                   length(first_name) + 1,
                   length(full_name) - length(first_name) - length(last_name)
               )
           ),
           ''
       );

ALTER TABLE users
    ALTER COLUMN first_name SET NOT NULL,
    ALTER COLUMN last_name SET NOT NULL;

ALTER TABLE users
    ADD CONSTRAINT users_full_name_matches_parts CHECK (
        full_name = btrim(concat_ws(' ', first_name, middle_name, last_name))
    );

COMMENT ON COLUMN users.first_name IS 'Given name, used for greetings.';
COMMENT ON COLUMN users.middle_name IS 'Optional middle name.';
COMMENT ON COLUMN users.last_name IS 'Family name.';
