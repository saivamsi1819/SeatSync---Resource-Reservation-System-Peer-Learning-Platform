-- ============================================================================
-- 006_audit_notifications.sql
-- Immutable audit trail (JSONB) and in-app notifications.
-- ============================================================================

CREATE TABLE audit_logs (
    log_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id     BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    entity_type  VARCHAR(40) NOT NULL,
    entity_id    BIGINT,
    action       VARCHAR(60) NOT NULL,
    details      JSONB       NOT NULL DEFAULT '{}'::jsonb,
    ip_address   INET,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT audit_entity_type_present CHECK (length(trim(entity_type)) > 0),
    CONSTRAINT audit_action_present CHECK (length(trim(action)) > 0)
);

CREATE INDEX audit_entity_idx ON audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX audit_actor_idx ON audit_logs (actor_id, created_at DESC);
CREATE INDEX audit_created_idx ON audit_logs (created_at DESC);
-- JSONB containment queries, e.g. details @> '{"resource_id": 3}'
CREATE INDEX audit_details_gin_idx ON audit_logs USING gin (details);

CREATE TYPE notification_type AS ENUM (
    'booking_confirmed',
    'booking_cancelled',
    'maintenance_scheduled',
    'request_received',
    'request_accepted',
    'request_rejected',
    'session_scheduled',
    'session_cancelled',
    'waitlist_promoted',
    'equipment_due',
    'review_request',
    'admin_message'
);

CREATE TABLE notifications (
    notification_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id          BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    type             notification_type NOT NULL,
    title            VARCHAR(160) NOT NULL,
    body             TEXT NOT NULL DEFAULT '',
    link             VARCHAR(300),
    read_at          TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx
    ON notifications (user_id, created_at DESC)
    WHERE read_at IS NULL;
