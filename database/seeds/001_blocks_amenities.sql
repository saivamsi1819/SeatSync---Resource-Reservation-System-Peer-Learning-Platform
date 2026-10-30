-- ============================================================================
-- Seed 001 — blocks and amenities
-- Idempotent: safe to run repeatedly.
-- ============================================================================

INSERT INTO blocks (block_code, name, sort_order) VALUES
    ('CS', 'Computer Science Block', 1),
    ('EC', 'Electronics and Communication Block', 2),
    ('ME', 'Mechanical Engineering Block', 3),
    ('SH', 'Seminar Hall Complex', 4)
ON CONFLICT (block_code) DO NOTHING;

INSERT INTO amenities (name, category) VALUES
    ('Projector', 'classroom'),
    ('Whiteboard', 'classroom'),
    ('Smart Display', 'classroom'),
    ('Air Conditioning', 'common'),
    ('Campus Wi-Fi', 'common'),
    ('Power Outlets', 'common'),
    ('Video Conferencing', 'seminar'),
    ('Computing Workstations', 'lab'),
    ('Lab Benches', 'lab'),
    ('Soldering Stations', 'lab'),
    ('Heavy Machinery', 'workshop')
ON CONFLICT (name) DO NOTHING;
