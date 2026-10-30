-- ============================================================================
-- 007_views.sql
-- Read models used by the application and by the DBMS lab. Views keep complex
-- joins in one place and demonstrate logical data independence.
-- ============================================================================

-- Public catalogue: never includes BYTEA image bytes.
CREATE VIEW v_resource_catalogue AS
SELECT
    r.resource_id,
    r.code,
    r.name,
    r.block_code,
    b.name AS block_name,
    r.floor,
    r.kind,
    r.capacity,
    r.min_occupancy,
    r.description,
    r.is_active,
    r.data_verified,
    COALESCE(
        (
            SELECT array_agg(a.name ORDER BY a.name)
              FROM resource_amenities ra
              JOIN amenities a ON a.amenity_id = ra.amenity_id
             WHERE ra.resource_id = r.resource_id
        ),
        ARRAY[]::varchar[]
    ) AS amenities,
    (
        SELECT i.image_id
          FROM resource_images i
         WHERE i.resource_id = r.resource_id AND i.is_primary
         LIMIT 1
    ) AS primary_image_id
FROM resources r
LEFT JOIN blocks b ON b.block_code = r.block_code;

COMMENT ON VIEW v_resource_catalogue IS
    'Catalogue read model. Image bytes are deliberately excluded; use the image endpoint.';

-- Utilization per resource, used by the admin dashboard.
CREATE VIEW v_resource_utilization AS
SELECT
    r.resource_id,
    r.code,
    r.name,
    r.kind,
    r.capacity,
    COUNT(res.reservation_id) FILTER (
        WHERE res.status IN ('confirmed', 'completed')
    )::int AS total_bookings,
    COALESCE(
        SUM(EXTRACT(EPOCH FROM (res.end_time - res.start_time)) / 3600.0)
            FILTER (WHERE res.status IN ('confirmed', 'completed')),
        0
    )::numeric(10, 2) AS booked_hours,
    MIN(res.start_time) FILTER (
        WHERE res.status = 'confirmed' AND res.start_time > NOW()
    ) AS next_booking_at
FROM resources r
LEFT JOIN reservations res ON res.resource_id = r.resource_id
GROUP BY r.resource_id, r.code, r.name, r.kind, r.capacity;

-- Upcoming sessions with teacher, room, and seat count.
CREATE VIEW v_upcoming_sessions AS
SELECT
    s.session_id,
    s.listing_id,
    l.title,
    l.format,
    l.max_participants,
    teacher.user_id AS teacher_id,
    teacher.full_name AS teacher_name,
    s.start_time,
    s.end_time,
    s.status,
    r.name AS room_name,
    r.code AS room_code,
    COUNT(p.learner_id) FILTER (
        WHERE p.attendance_status = 'registered'
    )::int AS enrolled_learners
FROM learning_sessions s
JOIN learning_listings l ON l.listing_id = s.listing_id
JOIN users teacher ON teacher.user_id = l.teacher_id
LEFT JOIN reservations res ON res.reservation_id = s.reservation_id
LEFT JOIN resources r ON r.resource_id = res.resource_id
LEFT JOIN session_participants p ON p.session_id = s.session_id
WHERE s.status = 'scheduled'
GROUP BY s.session_id, s.listing_id, l.title, l.format, l.max_participants,
         teacher.user_id, teacher.full_name, s.start_time, s.end_time, s.status,
         r.name, r.code;

-- Roster for one session, including review status.
CREATE VIEW v_session_roster AS
SELECT
    p.session_id,
    p.learner_id,
    u.full_name AS learner_name,
    u.roll_number,
    u.department,
    p.attendance_status,
    p.request_id,
    rev.review_id,
    rev.rating
FROM session_participants p
JOIN users u ON u.user_id = p.learner_id
LEFT JOIN session_reviews rev
       ON rev.session_id = p.session_id AND rev.learner_id = p.learner_id;

-- Users without credentials or email; safe to expose to authenticated staff.
CREATE VIEW v_public_users AS
SELECT
    user_id,
    full_name,
    role,
    roll_number,
    department,
    program_code,
    admission_year,
    is_active,
    created_at
FROM users;

-- Teacher pending-request queue (Report E in the original project).
CREATE VIEW v_teacher_pending_requests AS
SELECT
    q.request_id,
    l.listing_id,
    l.title AS listing_title,
    l.teacher_id,
    q.learner_id,
    u.full_name AS learner_name,
    u.roll_number,
    q.message,
    q.created_at
FROM learning_requests q
JOIN learning_listings l ON l.listing_id = q.listing_id
JOIN users u ON u.user_id = q.learner_id
WHERE q.status = 'pending';
