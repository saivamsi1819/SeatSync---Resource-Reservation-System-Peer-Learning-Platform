-- ============================================================================
-- Seed 003 — equipment inventory and teaching skills
-- Idempotent: safe to run repeatedly.
-- ============================================================================

INSERT INTO equipment (name, category, description, total_quantity, available_quantity) VALUES
    ('Welding machine', 'mechanical', 'Arc welding unit for workshop use. Requires supervision.', 2, 2),
    ('Screwdriver set', 'mechanical', 'Assorted flat-head and Phillips screwdriver set.', 10, 10),
    ('Soldering station', 'electronics', 'Temperature-controlled soldering station.', 6, 6),
    ('Resistor assortment pack', 'electronics', 'Mixed through-hole resistor pack for lab exercises.', 25, 25),
    ('Capacitor assortment pack', 'electronics', 'Mixed electrolytic and ceramic capacitor pack.', 25, 25),
    ('Digital multimeter', 'electronics', 'Handheld digital multimeter for measurements.', 8, 8),
    ('Arduino starter kit', 'electronics', 'Microcontroller board with sensors and jumper wires.', 10, 10)
ON CONFLICT (name) DO NOTHING;

INSERT INTO skills (name, category) VALUES
    ('React.js & Modern Web Architecture', 'Web Development'),
    ('PostgreSQL Query Optimization & Indexing', 'Database Systems'),
    ('Python Data Science & Pandas', 'Data Science'),
    ('Rust Systems & Memory Safety', 'Systems Programming'),
    ('Docker & Microservices Deployment', 'Cloud & DevOps'),
    ('Algorithm Design & Competitive Coding', 'Computer Science'),
    ('VLSI Design Fundamentals', 'Electronics'),
    ('CAD & Solid Modelling', 'Mechanical Engineering')
ON CONFLICT (name) DO NOTHING;
