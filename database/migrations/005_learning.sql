-- ============================================================================
-- 005_learning.sql
-- Peer-learning marketplace: skills, listings, requests, sessions,
-- participants, waitlist, and reviews.
--
-- DBMS concepts demonstrated here:
--   * Many-to-many / associative entities (participants, waitlist)
--   * Composite keys and composite foreign keys
--   * Full-text search index (GIN)
--   * Cross-table triggers (session/reservation consistency, review integrity)
-- ============================================================================

CREATE TYPE teaching_format AS ENUM ('individual', 'group');
CREATE TYPE difficulty_level AS ENUM ('beginner', 'intermediate', 'advanced');
CREATE TYPE listing_status AS ENUM ('draft', 'published', 'paused', 'closed');
CREATE TYPE request_status AS ENUM ('pending', 'accepted', 'rejected', 'withdrawn');
CREATE TYPE session_status AS ENUM ('scheduled', 'completed', 'cancelled');
CREATE TYPE attendance_status AS ENUM ('registered', 'attended', 'absent', 'cancelled');
CREATE TYPE waitlist_status AS ENUM ('waiting', 'promoted', 'expired', 'withdrawn');

CREATE TABLE skills (
    skill_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name      VARCHAR(100) NOT NULL UNIQUE,
    category  VARCHAR(80)  NOT NULL
);

CREATE TABLE learning_listings (
    listing_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id        BIGINT NOT NULL REFERENCES users(user_id),
    skill_id          BIGINT NOT NULL REFERENCES skills(skill_id),
    title             VARCHAR(160) NOT NULL,
    description       TEXT         NOT NULL,
    format            teaching_format NOT NULL,
    difficulty        difficulty_level NOT NULL,
    max_participants  INTEGER      NOT NULL DEFAULT 1,
    status            listing_status NOT NULL DEFAULT 'published',

    -- Full-text search over title + description. Kept in the table as a
    -- generated column so it can never get out of sync.
    search_vector     TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, ''))
    ) STORED,

    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT listings_capacity_format CHECK (
        (format = 'individual' AND max_participants = 1)
        OR (format = 'group' AND max_participants >= 2)
    ),
    CONSTRAINT listings_description_present CHECK (length(trim(description)) >= 20)
);

CREATE INDEX listings_skill_status_idx ON learning_listings (skill_id, status);
CREATE INDEX listings_teacher_idx ON learning_listings (teacher_id);
CREATE INDEX listings_published_idx
    ON learning_listings (created_at DESC)
    WHERE status = 'published';
CREATE INDEX listings_search_idx ON learning_listings USING gin (search_vector);

CREATE TRIGGER trg_listings_updated_at
    BEFORE UPDATE ON learning_listings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE learning_requests (
    request_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    listing_id  BIGINT NOT NULL REFERENCES learning_listings(listing_id),
    learner_id  BIGINT NOT NULL REFERENCES users(user_id),
    message     TEXT,
    status      request_status NOT NULL DEFAULT 'pending',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Required as the target of the composite FK from session_participants.
    CONSTRAINT learning_requests_id_listing_unique UNIQUE (request_id, listing_id)
);

-- A learner may have at most one live request per listing. Withdrawn/rejected
-- requests are excluded, so a student can apply again later if allowed.
CREATE UNIQUE INDEX learning_requests_live_unique
    ON learning_requests (listing_id, learner_id)
    WHERE status IN ('pending', 'accepted');

CREATE INDEX learning_requests_listing_status_idx
    ON learning_requests (listing_id, status);
CREATE INDEX learning_requests_learner_idx
    ON learning_requests (learner_id, created_at DESC);

CREATE TRIGGER trg_requests_updated_at
    BEFORE UPDATE ON learning_requests
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE learning_sessions (
    session_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    listing_id      BIGINT NOT NULL REFERENCES learning_listings(listing_id),
    reservation_id  BIGINT UNIQUE REFERENCES reservations(reservation_id),
    start_time      TIMESTAMPTZ NOT NULL,
    end_time        TIMESTAMPTZ NOT NULL,
    status          session_status NOT NULL DEFAULT 'scheduled',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT sessions_time_order CHECK (end_time > start_time),
    CONSTRAINT sessions_duration
        CHECK (end_time - start_time BETWEEN INTERVAL '15 minutes' AND INTERVAL '8 hours'),
    -- Target for the composite FK from session_participants.
    CONSTRAINT sessions_id_listing_unique UNIQUE (session_id, listing_id)
);

CREATE INDEX sessions_listing_start_idx ON learning_sessions (listing_id, start_time);
CREATE INDEX sessions_upcoming_idx
    ON learning_sessions (start_time)
    WHERE status = 'scheduled';

CREATE TRIGGER trg_sessions_updated_at
    BEFORE UPDATE ON learning_sessions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- A session that reserves a room must use exactly that reservation's slot and
-- belong to the teacher who owns the reservation.
CREATE OR REPLACE FUNCTION validate_session_reservation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_start      TIMESTAMPTZ;
    v_end        TIMESTAMPTZ;
    v_user_id    BIGINT;
    v_teacher_id BIGINT;
BEGIN
    IF NEW.reservation_id IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT start_time, end_time, user_id
      INTO v_start, v_end, v_user_id
      FROM reservations
     WHERE reservation_id = NEW.reservation_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Reservation % does not exist.', NEW.reservation_id
            USING ERRCODE = '23503';
    END IF;

    SELECT teacher_id INTO v_teacher_id
      FROM learning_listings
     WHERE listing_id = NEW.listing_id;

    IF v_user_id <> v_teacher_id THEN
        RAISE EXCEPTION 'The linked reservation belongs to a different user.'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.start_time <> v_start OR NEW.end_time <> v_end THEN
        RAISE EXCEPTION 'Session times must match the linked room reservation.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_session_reservation_consistency
    BEFORE INSERT OR UPDATE OF reservation_id, start_time, end_time, listing_id
    ON learning_sessions
    FOR EACH ROW EXECUTE FUNCTION validate_session_reservation();

CREATE TABLE session_participants (
    session_id         BIGINT NOT NULL,
    learner_id         BIGINT NOT NULL REFERENCES users(user_id),
    request_id         BIGINT NOT NULL UNIQUE,
    listing_id         BIGINT NOT NULL,
    attendance_status  attendance_status NOT NULL DEFAULT 'registered',
    joined_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (session_id, learner_id),
    FOREIGN KEY (session_id, listing_id)
        REFERENCES learning_sessions(session_id, listing_id),
    FOREIGN KEY (request_id, listing_id)
        REFERENCES learning_requests(request_id, listing_id)
);

CREATE INDEX participants_session_idx ON session_participants (session_id);
CREATE INDEX participants_learner_idx ON session_participants (learner_id);

CREATE TABLE session_waitlist (
    waitlist_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id   BIGINT NOT NULL REFERENCES learning_sessions(session_id),
    learner_id   BIGINT NOT NULL REFERENCES users(user_id),
    position     INTEGER NOT NULL,
    status       waitlist_status NOT NULL DEFAULT 'waiting',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT waitlist_position_positive CHECK (position > 0),
    CONSTRAINT waitlist_unique_learner UNIQUE (session_id, learner_id)
);

-- Only one person can occupy a given waiting position.
CREATE UNIQUE INDEX waitlist_position_unique
    ON session_waitlist (session_id, position)
    WHERE status = 'waiting';

CREATE INDEX waitlist_session_idx
    ON session_waitlist (session_id, position)
    WHERE status = 'waiting';

CREATE TRIGGER trg_waitlist_updated_at
    BEFORE UPDATE ON session_waitlist
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE session_reviews (
    review_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id  BIGINT NOT NULL REFERENCES learning_sessions(session_id),
    learner_id  BIGINT NOT NULL REFERENCES users(user_id),
    rating      SMALLINT NOT NULL,
    comment     TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT reviews_rating_range CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT reviews_once_per_session UNIQUE (session_id, learner_id)
);

CREATE INDEX reviews_session_idx ON session_reviews (session_id);

-- Only an attendee of a completed session can review it.
CREATE OR REPLACE FUNCTION validate_review()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_status      session_status;
    v_attendance  attendance_status;
BEGIN
    SELECT status INTO v_status
      FROM learning_sessions
     WHERE session_id = NEW.session_id;

    IF v_status <> 'completed' THEN
        RAISE EXCEPTION 'Only completed sessions can be reviewed.'
            USING ERRCODE = '23514';
    END IF;

    SELECT attendance_status INTO v_attendance
      FROM session_participants
     WHERE session_id = NEW.session_id AND learner_id = NEW.learner_id;

    IF NOT FOUND OR v_attendance <> 'attended' THEN
        RAISE EXCEPTION 'Only learners who attended may review a session.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_review
    BEFORE INSERT ON session_reviews
    FOR EACH ROW EXECUTE FUNCTION validate_review();
