-- ============================================================================
-- 002_identity.sql
-- One users table for students and the single administrator, plus revocable
-- server-side sessions.
--
-- DBMS concepts demonstrated here:
--   * Domain / CHECK constraints (role, email, roll format)
--   * Derived (generated) attributes: department, admission year, programme
--   * Candidate keys: user_id, email, roll_number
--   * Referential integrity from sessions to users
-- ============================================================================

CREATE TABLE users (
    user_id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name       VARCHAR(120) NOT NULL,
    email           VARCHAR(255) NOT NULL,
    password_hash   TEXT         NOT NULL,
    role            VARCHAR(10)  NOT NULL DEFAULT 'student',
    roll_number     VARCHAR(12),

    -- Derived attributes (PostgreSQL generated columns). They cannot drift
    -- away from roll_number because the database computes them.
    department      VARCHAR(2)   GENERATED ALWAYS AS (substring(roll_number FROM 4 FOR 2)) STORED,
    admission_year  SMALLINT     GENERATED ALWAYS AS ((2000 + substring(roll_number FROM 2 FOR 2)::smallint)::smallint) STORED,
    program_code    CHAR(1)      GENERATED ALWAYS AS (left(roll_number, 1)::char(1)) STORED,

    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    last_login_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT users_email_unique UNIQUE (email),
    CONSTRAINT users_email_lowercase CHECK (email = lower(email)),
    CONSTRAINT users_role_check CHECK (role IN ('student', 'admin')),

    -- A student is identified by a IIITDM roll number, and the email is always
    -- derived from it. Format: <program><yy><dept><nnnn>@iiitk.ac.in
    CONSTRAINT users_student_identity CHECK (
        role <> 'student' OR (
            roll_number IS NOT NULL
            AND roll_number ~ '^[125][0-9]{2}(cs|ec|me|ad)[0-9]{4}$'
            AND email = roll_number || '@iiitk.ac.in'
        )
    ),
    -- The single administrator has no roll number.
    CONSTRAINT users_admin_identity CHECK (role <> 'admin' OR roll_number IS NULL)
);

CREATE UNIQUE INDEX users_roll_number_unique
    ON users (roll_number)
    WHERE roll_number IS NOT NULL;

CREATE INDEX users_role_active_idx ON users (role, is_active);

COMMENT ON COLUMN users.program_code IS
    '1 = B.Tech, 2 = M.Tech, 5 = Dual Degree (assumption A1 in the product spec).';

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- Revocable sessions. The browser only ever holds an opaque refresh token in
-- an HttpOnly cookie; the database stores its SHA-256 hash.
-- ----------------------------------------------------------------------------
CREATE TABLE user_sessions (
    session_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             BIGINT      NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    refresh_token_hash  TEXT        NOT NULL UNIQUE,
    user_agent          VARCHAR(300),
    ip_address          INET,
    expires_at          TIMESTAMPTZ NOT NULL,
    revoked_at          TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT user_sessions_expiry CHECK (expires_at > created_at)
);

CREATE INDEX user_sessions_user_idx ON user_sessions (user_id, expires_at DESC);
CREATE INDEX user_sessions_active_idx
    ON user_sessions (expires_at)
    WHERE revoked_at IS NULL;
