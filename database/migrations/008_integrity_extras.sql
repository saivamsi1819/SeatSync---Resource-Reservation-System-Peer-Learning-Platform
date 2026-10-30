-- ============================================================================
-- 008_integrity_extras.sql
-- Invariants that are easier to add after the core tables exist.
-- ============================================================================

-- The institution has exactly one administrator. A partial unique index on a
-- constant expression makes a second admin row impossible, regardless of which
-- code path tries to insert it.
CREATE UNIQUE INDEX users_single_admin
    ON users ((1))
    WHERE role = 'admin';

COMMENT ON INDEX users_single_admin IS
    'Guarantees at most one row with role = admin.';
