-- ============================================================================
-- 001_foundation.sql
-- Extensions, reference blocks, and shared helper functions.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Academic blocks. Resources may have a NULL block until the campus map is
-- confirmed by the admin; nothing in the application hard-codes block names.
CREATE TABLE blocks (
    block_code  VARCHAR(4)  PRIMARY KEY,
    name        VARCHAR(120) NOT NULL,
    sort_order  SMALLINT    NOT NULL DEFAULT 0
);

COMMENT ON TABLE blocks IS 'Campus blocks (CS, EC, ME, seminar complex).';

-- Generic updated_at trigger used by every table that has the column.
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION set_updated_at() IS
    'BEFORE UPDATE trigger: keeps updated_at accurate without application code.';
