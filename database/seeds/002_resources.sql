-- ============================================================================
-- Seed 002 — IIITDM Kurnool resource catalogue (provisional)
--
-- Capacities and floor assignments are placeholders until the administrator
-- verifies them in the UI (resources.data_verified stays FALSE).
-- Block assignment is deliberately conservative: AD classrooms are left
-- unassigned because their block is not confirmed yet.
-- ============================================================================

INSERT INTO resources (code, name, block_code, floor, kind, capacity, min_occupancy, description) VALUES
    -- Computer Science block
    ('CS-101', 'CS Classroom 101', 'CS', NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Capacity and floor to be verified by the administrator.'),
    ('CS-102', 'CS Classroom 102', 'CS', NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Capacity and floor to be verified by the administrator.'),
    ('CS-201', 'CS Classroom 201', 'CS', NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Capacity and floor to be verified by the administrator.'),
    ('CS-202', 'CS Classroom 202', 'CS', NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Capacity and floor to be verified by the administrator.'),

    -- AD classrooms (block not yet confirmed)
    ('AD-101', 'AD Classroom 101', NULL, NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Block and floor to be confirmed.'),
    ('AD-102', 'AD Classroom 102', NULL, NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Block and floor to be confirmed.'),

    -- Computer Science labs
    ('CS-LAB-COMP', 'Computing Lab', 'CS', NULL, 'lab', 60, 1,
     'General computing laboratory with workstation benches.'),
    ('CS-LAB-SE', 'Software Engineering Lab', 'CS', NULL, 'lab', 40, 1,
     'Project and software engineering laboratory.'),
    ('CS-LAB-HPC', 'High Performance Computing Lab', 'CS', NULL, 'lab', 30, 1,
     'High performance computing laboratory.'),
    ('CS-LAB-AIDS', 'AI & Data Science Lab', 'CS', NULL, 'lab', 40, 1,
     'Artificial intelligence and data science laboratory.'),

    -- Electronics and Communication block
    ('EC-101', 'EC Classroom 101', 'EC', NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Capacity and floor to be verified by the administrator.'),
    ('EC-102', 'EC Classroom 102', 'EC', NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Capacity and floor to be verified by the administrator.'),
    ('EC-201', 'EC Classroom 201', 'EC', NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Capacity and floor to be verified by the administrator.'),
    ('EC-202', 'EC Classroom 202', 'EC', NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Capacity and floor to be verified by the administrator.'),
    ('EC-LAB-VLSI', 'VLSI Lab', 'EC', NULL, 'lab', 30, 1,
     'VLSI design and verification laboratory.'),
    ('EC-LAB-DE', 'Digital Electronics Lab', 'EC', NULL, 'lab', 30, 1,
     'Digital electronics laboratory with soldering stations.'),

    -- Mechanical Engineering block
    ('ME-101', 'ME Classroom 101', 'ME', NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Capacity and floor to be verified by the administrator.'),
    ('ME-102', 'ME Classroom 102', 'ME', NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Capacity and floor to be verified by the administrator.'),
    ('ME-201', 'ME Classroom 201', 'ME', NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Capacity and floor to be verified by the administrator.'),
    ('ME-202', 'ME Classroom 202', 'ME', NULL, 'classroom', 60, 1,
     'Provisional catalogue entry. Capacity and floor to be verified by the administrator.'),
    ('ME-LAB-CAD', 'Computer Aided Design Lab', 'ME', NULL, 'lab', 30, 1,
     'CAD workstations for design and simulation coursework.'),
    ('ME-WORKSHOP', 'Mechanical Workshop', 'ME', NULL, 'workshop', 40, 1,
     'Mechanical workshop with welding, fitting, and machining equipment.'),

    -- Seminar hall complex (hard occupancy rules from the product spec)
    ('SH-KRISHNA', 'Krishna Seminar Hall', 'SH', NULL, 'seminar_hall', 300, 151,
     'Large seminar hall. Bookable only for events with more than 150 expected attendees.'),
    ('SH-THUNGABHADRA', 'Thungabhadra Seminar Hall', 'SH', NULL, 'seminar_hall', 150, 81,
     'Mid-size seminar hall. Bookable only for events with more than 80 expected attendees.'),
    ('SH-HUNDRI', 'Hundri Seminar Hall', 'SH', NULL, 'seminar_hall', 150, 81,
     'Mid-size seminar hall. Bookable only for events with more than 80 expected attendees.')
ON CONFLICT (code) DO NOTHING;

-- Amenities by room kind.
INSERT INTO resource_amenities (resource_id, amenity_id)
SELECT r.resource_id, a.amenity_id
  FROM resources r
  JOIN amenities a ON a.name IN ('Campus Wi-Fi', 'Power Outlets')
ON CONFLICT DO NOTHING;

INSERT INTO resource_amenities (resource_id, amenity_id)
SELECT r.resource_id, a.amenity_id
  FROM resources r
  JOIN amenities a ON a.name IN ('Projector', 'Whiteboard', 'Air Conditioning')
 WHERE r.kind = 'classroom'
ON CONFLICT DO NOTHING;

INSERT INTO resource_amenities (resource_id, amenity_id)
SELECT r.resource_id, a.amenity_id
  FROM resources r
  JOIN amenities a ON a.name IN ('Projector', 'Computing Workstations', 'Lab Benches', 'Air Conditioning')
 WHERE r.kind IN ('lab', 'workshop')
ON CONFLICT DO NOTHING;

INSERT INTO resource_amenities (resource_id, amenity_id)
SELECT r.resource_id, a.amenity_id
  FROM resources r
  JOIN amenities a ON a.name IN ('Projector', 'Smart Display', 'Video Conferencing', 'Air Conditioning')
 WHERE r.kind = 'seminar_hall'
ON CONFLICT DO NOTHING;
