/* Schema verification harness — run with: npm run db:verify */
const { Client } = require('pg');
const config = require('../src/config/env');

const cfg = {
  host: config.DB_HOST,
  port: config.DB_PORT,
  user: config.DB_USER,
  password: config.DB_PASSWORD,
  database: config.DB_NAME,
};

let passed = 0;
let failed = 0;

function ok(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${name} ${detail}`);
  }
}

async function expectError(client, name, sql, params, expectedCode) {
  await client.query('SAVEPOINT sp');
  try {
    await client.query(sql, params);
    failed += 1;
    console.log(`FAIL  ${name} (expected error ${expectedCode}, got success)`);
  } catch (err) {
    if (String(err.code) === String(expectedCode)) {
      passed += 1;
      console.log(`PASS  ${name} (${err.code})`);
    } else {
      failed += 1;
      console.log(`FAIL  ${name} (expected ${expectedCode}, got ${err.code}: ${err.message})`);
    }
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT sp');
  }
}

async function expectSuccess(client, name, sql, params) {
  await client.query('SAVEPOINT sp');
  try {
    const res = await client.query(sql, params);
    passed += 1;
    console.log(`PASS  ${name}`);
    await client.query('ROLLBACK TO SAVEPOINT sp');
    return res;
  } catch (err) {
    failed += 1;
    console.log(`FAIL  ${name} (${err.code}: ${err.message})`);
    await client.query('ROLLBACK TO SAVEPOINT sp');
    return null;
  }
}

(async () => {
  const client = new Client(cfg);
  await client.connect();
  await client.query('BEGIN');

  // ---- identity -----------------------------------------------------------
  const s1 = await client.query(
    `INSERT INTO users (full_name, first_name, last_name, email, password_hash, role, roll_number)
     VALUES ('Test Student', 'Test', 'Student', '124cs0024@iiitk.ac.in', 'x', 'student', '124cs0024')
     RETURNING user_id, department, admission_year, program_code;`
  );
  ok(
    'generated attributes derive from roll number',
    s1.rows[0].department === 'cs' &&
      s1.rows[0].admission_year === 2024 &&
      s1.rows[0].program_code === '1',
    JSON.stringify(s1.rows[0])
  );

  await expectError(
    client,
    'student email must equal roll@iiitk.ac.in',
    `INSERT INTO users (full_name, first_name, last_name, email, password_hash, role, roll_number)
     VALUES ('Bad Email', 'Bad', 'Email', 'someone@example.com', 'x', 'student', '124cs0099')`,
    [],
    '23514'
  );

  await expectError(
    client,
    'invalid roll format rejected',
    `INSERT INTO users (full_name, first_name, last_name, email, password_hash, role, roll_number)
     VALUES ('Bad Roll', 'Bad', 'Roll', '124xx0099@iiitk.ac.in', 'x', 'student', '124xx0099')`,
    [],
    '23514'
  );

  await expectError(
    client,
    'admin cannot carry a roll number',
    `INSERT INTO users (full_name, first_name, last_name, email, password_hash, role, roll_number)
     VALUES ('Bad Admin', 'Bad', 'Admin', 'bad-admin@iiitk.ac.in', 'x', 'admin', '124cs0099')`,
    [],
    '23514'
  );

  // The single admin may already exist in a real database (and must not be
  // deleted just to run tests). Reuse it, or create a temporary one inside the
  // transaction if the database is still empty.
  const existingAdmin = await client.query(
    `SELECT user_id FROM users WHERE role = 'admin' ORDER BY user_id LIMIT 1;`
  );
  let adminId;
  if (existingAdmin.rowCount > 0) {
    adminId = existingAdmin.rows[0].user_id;
  } else {
    const admin = await client.query(
      `INSERT INTO users (full_name, first_name, last_name, email, password_hash, role)
       VALUES ('Admin User', 'Admin', 'User', 'admin@iiitk.ac.in', 'x', 'admin')
       RETURNING user_id;`
    );
    adminId = admin.rows[0].user_id;
  }

  await expectError(
    client,
    'only one admin allowed',
    `INSERT INTO users (full_name, first_name, last_name, email, password_hash, role)
     VALUES ('Second Admin', 'Second', 'Admin', 'admin2@iiitk.ac.in', 'x', 'admin')`,
    [],
    '23505'
  );

  const s2 = await client.query(
    `INSERT INTO users (full_name, first_name, last_name, email, password_hash, role, roll_number)
     VALUES ('Second Student', 'Second', 'Student', '124ec0007@iiitk.ac.in', 'x', 'student', '124ec0007')
     RETURNING user_id;`
  );
  const student2 = s2.rows[0].user_id;
  const student1 = s1.rows[0].user_id;

  // ---- booking helpers ----------------------------------------------------
  const sat = '2026-10-31'; // Saturday
  const base = {
    description: 'A test workshop with a sufficiently long description.',
    purpose: 'workshop',
    expected_attendees: 10,
  };

  async function book(resourceCode, start, end, extra = {}) {
    const resource = await client.query('SELECT resource_id FROM resources WHERE code = $1;', [resourceCode]);
    const payload = { ...base, ...extra };
    return client.query(
      `INSERT INTO reservations
         (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time,
          has_entry_fee, entry_fee_amount, entry_fee_details, is_credit_bearing)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING reservation_id, buffer_end;`,
      [
        payload.user_id || student1,
        resource.rows[0].resource_id,
        payload.title || 'Test booking',
        payload.description,
        payload.purpose,
        payload.expected_attendees,
        start,
        end,
        payload.has_entry_fee || false,
        payload.entry_fee_amount || null,
        payload.entry_fee_details || null,
        payload.is_credit_bearing || false,
      ]
    );
  }

  const first = await book('CS-101', `${sat} 10:00:00+05:30`, `${sat} 12:00:00+05:30`);
  ok('weekend booking accepted', first.rowCount === 1);
  const buffer = new Date(first.rows[0].buffer_end).toISOString();
  ok('changeover boundary is end + 15 minutes', buffer === '2026-10-31T06:45:00.000Z', buffer);

  await expectError(
    client,
    'weekday booking rejected',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='CS-102'), 'Weekday',
             'This description is long enough for the check.', 'event', 5,
             '2026-11-02 10:00:00+05:30', '2026-11-02 12:00:00+05:30')`,
    [student1],
    '23514'
  );

  await expectError(
    client,
    'overlapping booking rejected by exclusion constraint',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='CS-101'), 'Overlap',
             'This description is long enough for the check.', 'event', 5,
             '${sat} 11:00:00+05:30', '${sat} 13:00:00+05:30')`,
    [student1],
    '23P01'
  );

  await expectError(
    client,
    '14-minute gap rejected',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='CS-101'), 'Gap14',
             'This description is long enough for the check.', 'event', 5,
             '${sat} 12:14:00+05:30', '${sat} 13:14:00+05:30')`,
    [student1],
    '23P01'
  );

  await expectSuccess(
    client,
    'exactly 15-minute gap accepted',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='CS-101'), 'Gap15',
             'This description is long enough for the check.', 'event', 5,
             '${sat} 12:15:00+05:30', '${sat} 13:15:00+05:30')`,
    [student1]
  );

  await expectError(
    client,
    'expected attendees above capacity rejected',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='CS-102'), 'TooMany',
             'This description is long enough for the check.', 'event', 61,
             '${sat} 14:00:00+05:30', '${sat} 15:00:00+05:30')`,
    [student1],
    '23514'
  );

  await expectError(
    client,
    'seminar hall below minimum occupancy rejected',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='SH-KRISHNA'), 'Small event',
             'This description is long enough for the check.', 'event', 100,
             '${sat} 14:00:00+05:30', '${sat} 16:00:00+05:30')`,
    [student1],
    '23514'
  );

  await expectSuccess(
    client,
    'seminar hall at minimum occupancy accepted',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='SH-KRISHNA'), 'Large event',
             'This description is long enough for the check.', 'event', 151,
             '${sat} 14:00:00+05:30', '${sat} 16:00:00+05:30')`,
    [student1]
  );

  await expectError(
    client,
    'entry fee requires an amount',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time,
        has_entry_fee, is_credit_bearing, entry_fee_details)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='CS-202'), 'Fee',
             'This description is long enough for the check.', 'event', 5,
             '${sat} 10:00:00+05:30', '${sat} 11:00:00+05:30', TRUE, FALSE, NULL)`,
    [student1],
    '23514'
  );

  await expectError(
    client,
    'credit-bearing event must disclose fee details',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time,
        is_credit_bearing)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='CS-202'), 'Credits',
             'This description is long enough for the check.', 'event', 5,
             '${sat} 10:00:00+05:30', '${sat} 11:00:00+05:30', TRUE)`,
    [student1],
    '23514'
  );

  await expectError(
    client,
    'booking longer than 4 hours rejected',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='CS-202'), 'Long',
             'This description is long enough for the check.', 'event', 5,
             '${sat} 08:00:00+05:30', '${sat} 12:01:00+05:30')`,
    [student1],
    '23514'
  );

  await expectSuccess(
    client,
    'exactly 4-hour booking accepted',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='CS-202'), 'Four hours',
             'This description is long enough for the check.', 'event', 5,
             '${sat} 18:00:00+05:30', '${sat} 22:00:00+05:30')`,
    [student1]
  );

  const movable = await client.query(
    `SELECT reservation_id FROM reservations WHERE title = 'Test booking';`
  );
  await expectError(
    client,
    'booked slot cannot be moved or extended',
    `UPDATE reservations SET end_time = '${sat} 13:00:00+05:30'
      WHERE reservation_id = $1`,
    [movable.rows[0].reservation_id],
    '23514'
  );

  await expectError(
    client,
    'illegal status transition rejected',
    `UPDATE reservations SET status = 'pending' WHERE reservation_id = $1`,
    [movable.rows[0].reservation_id],
    '23514'
  );

  await expectError(
    client,
    'cancellation requires a reason',
    `UPDATE reservations SET status = 'cancelled' WHERE reservation_id = $1`,
    [movable.rows[0].reservation_id],
    '23514'
  );

  await expectSuccess(
    client,
    'cancellation with reason accepted',
    `UPDATE reservations SET status = 'cancelled', cancellation_reason = 'Test cancellation'
      WHERE reservation_id = $1`,
    [movable.rows[0].reservation_id]
  );

  // maintenance conflict
  await client.query(
    `INSERT INTO resource_maintenance (resource_id, start_time, end_time, reason, created_by)
     VALUES ((SELECT resource_id FROM resources WHERE code='CS-201'),
             '${sat} 09:00:00+05:30', '${sat} 11:00:00+05:30', 'Network maintenance', $1);`,
    [adminId]
  );
  await expectError(
    client,
    'booking overlapping maintenance rejected',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees, start_time, end_time)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='CS-201'), 'Maint',
             'This description is long enough for the check.', 'event', 5,
             '${sat} 10:00:00+05:30', '${sat} 11:00:00+05:30')`,
    [student1],
    '23P01'
  );

  // ---- images -------------------------------------------------------------
  await expectSuccess(
    client,
    'valid PNG image accepted',
    `INSERT INTO resource_images (resource_id, mime_type, image_data, is_primary)
     VALUES ((SELECT resource_id FROM resources WHERE code='CS-101'), 'image/png',
             decode('89504e470d0a1a0a', 'hex'), TRUE)`,
    []
  );
  await expectError(
    client,
    'non-image MIME rejected',
    `INSERT INTO resource_images (resource_id, mime_type, image_data)
     VALUES ((SELECT resource_id FROM resources WHERE code='CS-102'), 'text/plain', 'hello'::bytea)`,
    [],
    '23514'
  );
  await expectError(
    client,
    'image over 5 MB rejected',
    `INSERT INTO resource_images (resource_id, mime_type, image_data)
     VALUES ((SELECT resource_id FROM resources WHERE code='CS-102'), 'image/png',
             decode(repeat('00', 5242881), 'hex'))`,
    [],
    '23514'
  );

  await expectError(
    client,
    'maintenance windows cannot overlap each other',
    `INSERT INTO resource_maintenance (resource_id, start_time, end_time, reason)
     VALUES ((SELECT resource_id FROM resources WHERE code='CS-201'),
             '${sat} 10:00:00+05:30', '${sat} 12:00:00+05:30', 'Overlapping maintenance')`,
    [],
    '23P01'
  );

  // ---- equipment ----------------------------------------------------------
  await expectError(
    client,
    'equipment stock cannot go negative',
    `UPDATE equipment SET available_quantity = -1 WHERE name = 'Welding machine'`,
    [],
    '23514'
  );

  // ---- learning -----------------------------------------------------------
  const listing = await client.query(
    `INSERT INTO learning_listings (teacher_id, skill_id, title, description, format, difficulty, max_participants)
     VALUES ($1, (SELECT skill_id FROM skills LIMIT 1), 'Test listing',
             'A long enough description for the listing.', 'group', 'beginner', 2)
     RETURNING listing_id;`,
    [student1]
  );
  const listingId = listing.rows[0].listing_id;

  const roomBooking = await book('CS-202', `${sat} 16:00:00+05:30`, `${sat} 17:00:00+05:30`, {
    user_id: student1,
  });

  await expectError(
    client,
    'session times must match linked reservation',
    `INSERT INTO learning_sessions (listing_id, reservation_id, start_time, end_time)
     VALUES ($1, $2, '${sat} 16:30:00+05:30', '${sat} 17:30:00+05:30')`,
    [listingId, roomBooking.rows[0].reservation_id],
    '23514'
  );

  const sessionInsert = await client.query(
    `INSERT INTO learning_sessions (listing_id, reservation_id, start_time, end_time)
     VALUES ($1, $2, '${sat} 16:00:00+05:30', '${sat} 17:00:00+05:30')
     RETURNING session_id;`,
    [listingId, roomBooking.rows[0].reservation_id]
  );
  ok('session linked with matching reservation accepted', sessionInsert.rowCount === 1);

  const session = sessionInsert;
  await expectError(
    client,
    'review of a non-completed session rejected',
    `INSERT INTO session_reviews (session_id, learner_id, rating)
     VALUES ($1, $2, 5)`,
    [session.rows[0].session_id, student2],
    '23514'
  );

  // ---- fees, teams, payments ---------------------------------------------
  const student3 = (
    await client.query(
      `INSERT INTO users (full_name, first_name, last_name, email, password_hash, role, roll_number)
       VALUES ('Third Student', 'Third', 'Student', '124me0003@iiitk.ac.in', 'x', 'student', '124me0003')
       RETURNING user_id;`
    )
  ).rows[0].user_id;

  await expectError(
    client,
    'fee event without fee details rejected',
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees,
        start_time, end_time, has_entry_fee, entry_fee_amount)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='CS-102'), 'Paid event',
             'This description is long enough for the check.', 'event', 20,
             '${sat} 08:00:00+05:30', '${sat} 10:00:00+05:30', TRUE, 100)`,
    [student1],
    '23514'
  );

  const teamEvent = await client.query(
    `INSERT INTO reservations
       (user_id, resource_id, title, description, purpose, expected_attendees,
        start_time, end_time, has_entry_fee, entry_fee_amount, entry_fee_details,
        participation_mode, max_team_size, fee_basis)
     VALUES ($1, (SELECT resource_id FROM resources WHERE code='CS-102'), 'Robotics team workshop',
             'A team-based robotics workshop with a detailed description.', 'workshop', 20,
             '${sat} 08:00:00+05:30', '${sat} 10:00:00+05:30',
             TRUE, 100, 'INR 100 per participant', 'team', 4, 'per_person')
     RETURNING reservation_id;`,
    [student1]
  );
  const teamEventId = teamEvent.rows[0].reservation_id;
  ok('team event with disclosed fee created', teamEvent.rowCount === 1);

  const teamReg = await client.query(
    `INSERT INTO event_registrations
       (reservation_id, leader_user_id, participation_mode, team_name, team_size, amount_paise)
     VALUES ($1, $2, 'team', 'Team Alpha', 2, 20000)
     RETURNING registration_id;`,
    [teamEventId, student2]
  );
  const registrationId = teamReg.rows[0].registration_id;
  ok('team registration with correct price accepted', teamReg.rowCount === 1);

  await expectError(
    client,
    'registration with wrong price rejected',
    `INSERT INTO event_registrations
       (reservation_id, leader_user_id, participation_mode, team_name, team_size, amount_paise)
     VALUES ($1, $2, 'team', 'Team Beta', 2, 10000)`,
    [teamEventId, student3],
    '23514'
  );

  await expectError(
    client,
    'team larger than event maximum rejected',
    `INSERT INTO event_registrations
       (reservation_id, leader_user_id, participation_mode, team_name, team_size, amount_paise)
     VALUES ($1, $2, 'team', 'Team Gamma', 5, 50000)`,
    [teamEventId, student3],
    '23514'
  );

  await client.query(
    `INSERT INTO registration_members (registration_id, user_id, is_leader)
     VALUES ($1, $2, TRUE);`,
    [registrationId, student2]
  );
  await client.query(
    `INSERT INTO registration_members (registration_id, user_id, is_leader)
     VALUES ($1, $2, FALSE);`,
    [registrationId, student1]
  );
  await expectError(
    client,
    'team cannot exceed its declared size',
    `INSERT INTO registration_members (registration_id, user_id, is_leader)
     VALUES ($1, $2, FALSE)`,
    [registrationId, student3],
    '23514'
  );

  // A teammate can be invited by roll number before creating an account.
  const pendingTeam = await client.query(
    `INSERT INTO event_registrations
       (reservation_id, leader_user_id, participation_mode, team_name, team_size, amount_paise)
     VALUES ($1, $2, 'team', 'Team Pending', 2, 20000)
     RETURNING registration_id;`,
    [teamEventId, student3]
  );
  await client.query(
    `INSERT INTO registration_members (registration_id, roll_number, member_name)
     VALUES ($1, '124cs0099', 'Pending Member');`,
    [pendingTeam.rows[0].registration_id]
  );
  const pendingMember = await client.query(
    `SELECT user_id FROM registration_members
      WHERE registration_id = $1 AND roll_number = '124cs0099';`,
    [pendingTeam.rows[0].registration_id]
  );
  ok(
    'member can be invited by roll number before registering',
    pendingMember.rows[0].user_id === null
  );

  await client.query(
    `INSERT INTO users (full_name, first_name, last_name, email, password_hash, role, roll_number)
     VALUES ('Pending Member', 'Pending', 'Member', '124cs0099@iiitk.ac.in', 'x', 'student', '124cs0099');`
  );
  const linkedMember = await client.query(
    `SELECT user_id FROM registration_members
      WHERE registration_id = $1 AND roll_number = '124cs0099';`,
    [pendingTeam.rows[0].registration_id]
  );
  ok(
    'pending member is linked automatically when the account is created',
    linkedMember.rows[0].user_id !== null
  );

  const charge = await client.query(
    `INSERT INTO fee_transactions
       (registration_id, payer_user_id, amount_paise, idempotency_key)
     VALUES ($1, $2, 20000, 'idem-charge-1')
     RETURNING transaction_id, status;`,
    [registrationId, student2]
  );
  const chargeId = charge.rows[0].transaction_id;
  ok('charge starts in initiated state', charge.rows[0].status === 'initiated');

  await expectError(
    client,
    'duplicate idempotency key rejected',
    `INSERT INTO fee_transactions
       (registration_id, payer_user_id, amount_paise, idempotency_key)
     VALUES ($1, $2, 20000, 'idem-charge-1')`,
    [registrationId, student2],
    '23505'
  );

  await expectError(
    client,
    'charge amount must match registration',
    `INSERT INTO fee_transactions
       (registration_id, payer_user_id, amount_paise, idempotency_key)
     VALUES ($1, $2, 19999, 'idem-charge-wrong')`,
    [registrationId, student2],
    '23514'
  );

  // A charge cannot be inserted directly as succeeded.
  await expectError(
    client,
    'transactions must start initiated',
    `INSERT INTO fee_transactions
       (registration_id, payer_user_id, amount_paise, status, idempotency_key, settled_at)
     VALUES ($1, $2, 20000, 'succeeded', 'idem-charge-direct', NOW())`,
    [registrationId, student2],
    '23514'
  );

  await client.query(
    `UPDATE fee_transactions SET status = 'succeeded', provider_reference = 'sandbox-1'
      WHERE transaction_id = $1;`,
    [chargeId]
  );

  const afterCharge = await client.query(
    `SELECT (SELECT status FROM event_registrations WHERE registration_id = $1) AS reg_status,
            (SELECT count(*)::int FROM fee_transaction_events WHERE transaction_id = $2) AS events;`,
    [registrationId, chargeId]
  );
  ok(
    'successful charge confirms registration',
    afterCharge.rows[0].reg_status === 'confirmed'
  );
  ok('charge lifecycle is logged automatically', afterCharge.rows[0].events === 2);

  await expectError(
    client,
    'a settled charge cannot change status again',
    `UPDATE fee_transactions SET status = 'failed' WHERE transaction_id = $1`,
    [chargeId],
    '23514'
  );

  // A second successful charge for one registration is impossible.
  await client.query('SAVEPOINT sp_second');
  try {
    const second = await client.query(
      `INSERT INTO fee_transactions
         (registration_id, payer_user_id, amount_paise, idempotency_key)
       VALUES ($1, $2, 20000, 'idem-charge-2') RETURNING transaction_id;`,
      [registrationId, student2]
    );
    await client.query(
      `UPDATE fee_transactions SET status = 'succeeded' WHERE transaction_id = $1;`,
      [second.rows[0].transaction_id]
    );
    failed += 1;
    console.log('FAIL  second successful charge rejected (expected 23505, got success)');
  } catch (err) {
    if (err.code === '23505') {
      passed += 1;
      console.log('PASS  second successful charge rejected (23505)');
    } else {
      failed += 1;
      console.log(`FAIL  second successful charge (got ${err.code}: ${err.message})`);
    }
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT sp_second');
  }

  const refund = await client.query(
    `INSERT INTO fee_transactions
       (registration_id, payer_user_id, kind, amount_paise, parent_transaction_id, idempotency_key)
     VALUES ($1, $2, 'refund', 20000, $3, 'idem-refund-1')
     RETURNING transaction_id;`,
    [registrationId, student2, chargeId]
  );
  await client.query(
    `UPDATE fee_transactions SET status = 'succeeded' WHERE transaction_id = $1;`,
    [refund.rows[0].transaction_id]
  );

  const afterRefund = await client.query(
    `SELECT status FROM event_registrations WHERE registration_id = $1;`,
    [registrationId]
  );
  ok('successful refund marks registration refunded', afterRefund.rows[0].status === 'refunded');

  await expectError(
    client,
    'refund cannot exceed the original charge',
    `INSERT INTO fee_transactions
       (registration_id, payer_user_id, kind, amount_paise, parent_transaction_id, idempotency_key)
     VALUES ($1, $2, 'refund', 30000, $3, 'idem-refund-too-much')`,
    [registrationId, student2, chargeId],
    '23514'
  );

  await expectError(
    client,
    'retention policy refuses less than seven days',
    `SELECT purge_fee_events_older_than(6);`,
    [],
    'P0001'
  );

  await expectSuccess(
    client,
    'retention purge is allowed at seven days',
    `SELECT purge_fee_events_older_than(7) AS deleted;`,
    []
  );

  await expectError(
    client,
    'fee event log is append-only (no update)',
    `UPDATE fee_transaction_events SET details = '{}'::jsonb
      WHERE transaction_id = $1;`,
    [chargeId],
    '23514'
  );

  await expectError(
    client,
    'fee event log cannot be deleted directly',
    `DELETE FROM fee_transaction_events WHERE transaction_id = $1;`,
    [chargeId],
    '23514'
  );

  await client.query('ROLLBACK');
  console.log(`\n${passed} passed, ${failed} failed.`);
  await client.end();
  process.exit(failed === 0 ? 0 : 1);
})().catch(async (err) => {
  console.error('Verification crashed:', err);
  process.exit(1);
});
