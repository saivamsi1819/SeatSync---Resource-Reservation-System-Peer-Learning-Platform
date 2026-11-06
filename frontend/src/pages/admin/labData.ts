export interface VivaQuestionItem {
  id: string;
  category: 'Keys & Relations' | 'Normalization' | 'Transactions & ACID' | 'Indexing & Storage' | 'Concurrency & Isolation';
  question: string;
  shortAnswer: string;
  detailedAnswer: string;
  codeSnippet?: string;
  verifiedIn: string;
}

export interface DemoStepItem {
  minute: string;
  title: string;
  focus: string;
  screen: string;
  script: string;
  checkpoint: string;
}

export interface SchemaEntityItem {
  name: string;
  type: 'Strong Entity' | 'Weak Entity' | 'Junction (M:N)' | 'Transactional Ledger';
  primaryKey: string;
  candidateKeys: string[];
  foreignKeys: string[];
  invariants: string;
}

export interface NormalizationProofItem {
  table: string;
  form: string;
  candidateKeys: string;
  dependencies: string[];
  proof: string;
}

export const VIVA_QUESTIONS: VivaQuestionItem[] = [
  {
    id: 'viva-1',
    category: 'Keys & Relations',
    question: 'What is the difference between a Candidate Key, Primary Key, and Super Key in SeatSync?',
    shortAnswer: 'A super key is any uniquely identifying attribute set; a candidate key is a minimal super key; the primary key is chosen to identify tuples.',
    detailedAnswer:
      'In users, {user_id, email, full_name} is a super key. The minimal candidate keys are {user_id}, {email}, and {roll_number}. The database architect selected user_id (BIGINT GENERATED ALWAYS AS IDENTITY) as the primary key for join performance and 64-bit integer cache locality, while roll_number and email are guarded by unique constraints.',
    codeSnippet: `CREATE TABLE users (
  user_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  roll_number VARCHAR(20) UNIQUE,
  ...
);`,
    verifiedIn: 'database/migrations/002_identity.sql',
  },
  {
    id: 'viva-2',
    category: 'Keys & Relations',
    question: 'How does Three-Valued Logic (3VL) affect CHECK constraints? What bug did Migration 009 fix?',
    shortAnswer: 'CHECK constraints reject only FALSE; UNKNOWN passes silently. Nullable comparisons without IS NOT NULL cause checks to pass when NULL.',
    detailedAnswer:
      'In SQL boolean logic, comparisons with NULL yield UNKNOWN. A CHECK constraint is violated only when it evaluates to FALSE. If written as CHECK (entry_fee_amount > 0), when entry_fee_amount is NULL the condition evaluates to UNKNOWN and passes even if has_entry_fee is true! Migration 009 rewrote this with explicit IS NOT NULL guards.',
    codeSnippet: `CONSTRAINT reservation_fee_details_required CHECK (
  (has_entry_fee = false AND entry_fee_amount IS NULL) OR
  (has_entry_fee = true AND entry_fee_amount IS NOT NULL AND entry_fee_amount > 0)
)`,
    verifiedIn: 'database/migrations/009_fix_fee_constraint.sql',
  },
  {
    id: 'viva-3',
    category: 'Transactions & ACID',
    question: 'Why does SeatSync use an Exclusion Constraint (GiST) instead of application-level JavaScript checks?',
    shortAnswer: 'Application checks suffer from Time-of-Check to Time-of-Use (TOCTOU) race conditions. GiST exclusion constraints serialize range page allocation in PostgreSQL.',
    detailedAnswer:
      'If two Node.js requests arrive simultaneously, both can run SELECT count(*) and find 0 conflicts, then both run INSERT, producing a double booking. The GiST exclusion index no_overlapping_reservations locks the index page and compares tstzrange(start_time, buffer_end) with &&. The second transaction immediately receives SQLSTATE 23P01.',
    codeSnippet: `ALTER TABLE reservations
ADD CONSTRAINT no_overlapping_reservations
EXCLUDE USING gist (
  resource_id WITH =,
  tstzrange(start_time, buffer_end, '[)') WITH &&
)
WHERE (status IN ('confirmed', 'pending'));`,
    verifiedIn: 'database/migrations/004_reservations.sql',
  },
  {
    id: 'viva-4',
    category: 'Normalization',
    question: 'State why SeatSync relations are in Boyce-Codd Normal Form (BCNF).',
    shortAnswer: 'In every relation schema, for every non-trivial functional dependency X -> Y, X is a super key.',
    detailedAnswer:
      'In users, all attributes functionally depend on user_id, email, or roll_number, each of which is a candidate key. In resource_amenities, the composite key {resource_id, amenity_id} determines assigned_at. Amenities are normalized out into individual rows rather than stored as comma-separated values (1NF) or unnormalized columns.',
    codeSnippet: `-- Minimal composite primary key in junction
CREATE TABLE resource_amenities (
  resource_id INTEGER REFERENCES resources(resource_id) ON DELETE CASCADE,
  amenity_id INTEGER REFERENCES amenities(amenity_id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (resource_id, amenity_id)
);`,
    verifiedIn: 'docs/dbms/02-normalization-proofs.md',
  },
  {
    id: 'viva-5',
    category: 'Indexing & Storage',
    question: 'Why are room photos stored as BYTEA in a separate table instead of inside resources?',
    shortAnswer: 'To prevent buffer pool cache thrashing. Large binary data is moved to PostgreSQL out-of-line TOAST tables, keeping catalogue scans fast.',
    detailedAnswer:
      'Catalog queries (SELECT * FROM resources) read compact 8 KB pages. Storing multi-megabyte images in the main table would fill database shared memory with binary data, evicting query caches. Isolating images in resource_images moves them to pg_toast, keeping the resources relation ultra-lightweight (<2 ms queries).',
    codeSnippet: `CREATE TABLE resource_images (
  image_id SERIAL PRIMARY KEY,
  resource_id INTEGER NOT NULL REFERENCES resources(resource_id) ON DELETE CASCADE,
  image_data BYTEA NOT NULL,
  mime_type VARCHAR(50) NOT NULL
);`,
    verifiedIn: 'docs/adr/0002-images-in-postgres.md',
  },
  {
    id: 'viva-6',
    category: 'Transactions & ACID',
    question: 'How is the Lost Update anomaly prevented during library peer-study registration?',
    shortAnswer: 'Using pessimistic row locking (SELECT ... FOR UPDATE) and a database trigger that rejects registrations beyond capacity 4.',
    detailedAnswer:
      'When students register concurrently for the last seat of a 4-person library study group, the booking service issues SELECT ... FROM learning_listings WHERE listing_id = $1 FOR UPDATE. This blocks concurrent transactions until the first transaction commits its increment, preventing overselling.',
    codeSnippet: `const listing = await client.query(
  'SELECT capacity, registered_count FROM learning_listings WHERE listing_id = $1 FOR UPDATE',
  [listingId]
);
if (listing.rows[0].registered_count >= listing.rows[0].capacity) {
  throw new AppError('This study session is fully booked.', 409);
}`,
    verifiedIn: 'database/migrations/015_library_learning_registration.sql',
  },
  {
    id: 'viva-7',
    category: 'Indexing & Storage',
    question: 'What is the role of GIN indexes in SeatSync?',
    shortAnswer: 'GIN (Generalized Inverted Index) powers full-text search on search_vector and containment queries on audit_logs JSONB details.',
    detailedAnswer:
      'GIN maps tokens to row ID posting lists. For full-text search in learning_listings, a generated tsvector column (search_vector) is indexed via GIN, allowing plainto_tsquery lookups in under 0.1 ms. A second GIN index on audit_logs(details) accelerates JSON containment queries (@>).',
    codeSnippet: `CREATE INDEX listings_search_idx
ON learning_listings USING gin(search_vector);

CREATE INDEX audit_details_gin_idx
ON audit_logs USING gin(details);`,
    verifiedIn: 'database/migrations/005_learning.sql & 006_audit_notifications.sql',
  },
  {
    id: 'viva-8',
    category: 'Concurrency & Isolation',
    question: 'What is Strict 2PL and how does PostgreSQL implement it?',
    shortAnswer: 'Strict Two-Phase Locking holds all exclusive locks until transaction commit or rollback, preventing cascading aborts.',
    detailedAnswer:
      'Under Strict 2PL, a transaction acquires locks during its growing phase and releases no exclusive locks until after COMMIT or ROLLBACK. PostgreSQL automatically holds all row and table write locks until the transaction ends, guaranteeing that no other transaction can read uncommitted state.',
    verifiedIn: 'docs/theory/03-transactions-concurrency-and-2pl.md',
  },
];

export const DEMO_STEPS: DemoStepItem[] = [
  {
    minute: '00:00 – 01:30',
    title: '1. Architecture & Database-First Philosophy',
    focus: 'Raw SQL, No-ORM design, PostgreSQL 16 extensions',
    screen: 'Landing Page & System Architecture',
    script: 'Introduce SeatSync: a campus facility scheduling system where PostgreSQL is the single source of truth, enforcing all business invariants directly inside the database engine.',
    checkpoint: 'Show that Docker runs PostgreSQL 16 with btree_gist and Node.js uses raw parameterized SQL without any ORM.',
  },
  {
    minute: '01:30 – 03:30',
    title: '2. Student Identity & Relational Constraints',
    focus: 'Candidate keys, generated columns, domain CHECK constraints',
    screen: '/register and /resources',
    script: 'Demonstrate registration with roll number 124cs0024. Show that department and admission year are derived by generated columns. Try booking Seminar Hall Krishna with only 20 attendees to show minimum occupancy rejection.',
    checkpoint: 'Database rejects invalid email formats and enforces minimum attendance of 150 for Krishna Hall.',
  },
  {
    minute: '03:30 – 05:30',
    title: '3. GiST Exclusion & 15-Minute Changeover',
    focus: 'GiST temporal exclusion indexing, range types, buffer trigger',
    screen: '/resources and Room Booking Form',
    script: 'Book a room for Saturday 10:00 AM - 12:00 PM. Attempt to book the same room 11:00 AM - 01:00 PM in another tab. Then attempt to book at 12:05 PM to show the 15-minute cleaning buffer rejection.',
    checkpoint: 'PostgreSQL raises SQLSTATE 23P01 (exclusion_violation) on both overlap and buffer collision.',
  },
  {
    minute: '05:30 – 07:00',
    title: '4. Concurrency Control & Equipment Stock',
    focus: 'Pessimistic row locking, equipment ledger, non-negative CHECK',
    screen: '/learning and /equipment',
    script: 'Demonstrate peer-learning FCFS registration. Explain SELECT ... FOR UPDATE capacity check. Show equipment borrowing and returning decrements and restores stock transactionally.',
    checkpoint: 'Fifth registration fails; equipment stock never goes negative (equipment_stock_valid CHECK).',
  },
  {
    minute: '07:00 – 09:00',
    title: '5. Admin DBMS Lab Diagnostics',
    focus: 'PostgreSQL internal catalogs (pg_class, pg_index), EXPLAIN ANALYZE',
    screen: '/admin/lab',
    script: 'Walk through Tables & Storage catalog sizes, Index catalog (GiST/GIN/B-tree), Constraints catalog, and execute EXPLAIN ANALYZE on the GiST Range Exclusion benchmark query.',
    checkpoint: 'Explain Execution Time, Planning Time, and Index Scan buffers.',
  },
  {
    minute: '09:00 – 10:00',
    title: '6. Verification Harness & Wrap-Up',
    focus: 'Automated relational verification (53 assertions)',
    screen: 'Terminal: npm run db:verify',
    script: 'Run npm run db:verify in the terminal to show 53 independent mathematical assertions passing against the active database.',
    checkpoint: '53 passed, 0 failed. Conclude evaluation demo.',
  },
];

export const SCHEMA_ENTITIES: SchemaEntityItem[] = [
  {
    name: 'users',
    type: 'Strong Entity',
    primaryKey: 'user_id (BIGINT)',
    candidateKeys: ['{user_id}', '{email}', '{roll_number}'],
    foreignKeys: [],
    invariants: 'Single admin rule; student email must match <roll>@iiitk.ac.in; role in (student, admin).',
  },
  {
    name: 'resources',
    type: 'Strong Entity',
    primaryKey: 'resource_id (INTEGER)',
    candidateKeys: ['{resource_id}', '{code}'],
    foreignKeys: ['block_code -> blocks(code)'],
    invariants: 'Capacity > 0; code format uppercase; min_occupancy <= capacity.',
  },
  {
    name: 'resource_amenities',
    type: 'Junction (M:N)',
    primaryKey: '(resource_id, amenity_id)',
    candidateKeys: ['{resource_id, amenity_id}'],
    foreignKeys: ['resource_id -> resources (CASCADE)', 'amenity_id -> amenities (CASCADE)'],
    invariants: 'Atomic M:N mapping; no duplicate amenity assignments.',
  },
  {
    name: 'reservations',
    type: 'Transactional Ledger',
    primaryKey: 'reservation_id (BIGINT)',
    candidateKeys: ['{reservation_id}'],
    foreignKeys: ['resource_id -> resources (RESTRICT)', 'user_id -> users (RESTRICT)'],
    invariants: 'Weekend only (IST); 30m-4h duration; GiST exclusion prevents overlap with 15m buffer.',
  },
  {
    name: 'equipment',
    type: 'Strong Entity',
    primaryKey: 'equipment_id (INTEGER)',
    candidateKeys: ['{equipment_id}', '{code}'],
    foreignKeys: [],
    invariants: 'total_quantity >= 0, available_quantity <= total_quantity.',
  },
  {
    name: 'equipment_loans',
    type: 'Transactional Ledger',
    primaryKey: 'loan_id (BIGINT)',
    candidateKeys: ['{loan_id}'],
    foreignKeys: ['equipment_id -> equipment (RESTRICT)', 'user_id -> users (RESTRICT)'],
    invariants: 'Quantity > 0; due_at > borrowed_at; return closes loan and restores stock atomically.',
  },
  {
    name: 'learning_listings',
    type: 'Weak Entity',
    primaryKey: 'listing_id (BIGINT)',
    candidateKeys: ['{listing_id}'],
    foreignKeys: ['teacher_id -> users', 'skill_id -> skills', 'reservation_id -> reservations'],
    invariants: 'Capacity between 1 and 4 for library study; FTS search_vector indexed via GIN.',
  },
  {
    name: 'fee_transactions',
    type: 'Transactional Ledger',
    primaryKey: 'transaction_id (BIGINT)',
    candidateKeys: ['{transaction_id}', '{idempotency_key}'],
    foreignKeys: ['registration_id -> event_registrations'],
    invariants: 'Amount in integer paise; unique idempotency key; unidirectional status transition.',
  },
];

export const NORMALIZATION_PROOFS: NormalizationProofItem[] = [
  {
    table: 'users',
    form: 'BCNF',
    candidateKeys: '{user_id}, {email}, {roll_number}',
    dependencies: [
      'user_id -> all attributes',
      'email -> all attributes',
      'roll_number -> department, admission_year, program_code',
    ],
    proof: 'Since user_id, email, and roll_number are all candidate keys, every non-trivial functional dependency has a super key on its left-hand side. No partial or transitive dependencies exist.',
  },
  {
    table: 'resource_amenities',
    form: 'BCNF',
    candidateKeys: '{resource_id, amenity_id}',
    dependencies: ['{resource_id, amenity_id} -> assigned_at'],
    proof: 'Composite primary key has no proper subset that determines assigned_at (no partial dependency). The determinant is a super key, satisfying BCNF.',
  },
  {
    table: 'reservations',
    form: 'BCNF',
    candidateKeys: '{reservation_id}',
    dependencies: ['reservation_id -> all attributes', 'end_time -> buffer_end (via trigger)'],
    proof: 'buffer_end is a functional derivation maintained by trigger for GiST exclusion indexing. reservation_id is the unique primary key determining all reservation attributes.',
  },
  {
    table: 'equipment & loans',
    form: 'BCNF (Decomposed)',
    candidateKeys: 'equipment: {equipment_id}; equipment_loans: {loan_id}',
    dependencies: ['equipment_id -> code, name, stock', 'loan_id -> equipment_id, user_id, dates'],
    proof: 'Decomposed to prevent repeating equipment descriptions for each loan transaction. The intersection is {equipment_id}, which is the primary key of equipment, proving a lossless join decomposition.',
  },
];

