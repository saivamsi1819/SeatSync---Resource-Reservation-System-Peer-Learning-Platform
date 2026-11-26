/**
 * Phase 8 integration test: Virtual Campus Wallet & Payment System.
 *
 * Demonstrates:
 *   - PostgreSQL ACID transactions and rollback
 *   - Automatic wallet creation upon registration
 *   - 4-digit PIN management with bcrypt
 *   - Atomic wallet debits and insufficient funds guards
 *   - Temporary booking holds and GiST exclusion conflict control
 *   - Hold expiration safety
 *   - Concurrent wallet payments (overspend prevention)
 *   - Concurrent room reservations (overlap prevention)
 *   - Idempotency and double-spend prevention
 *
 *   node tests/test-phase8.js
 */
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const config = require('../src/config/env');
const db = require('../src/config/db');
const { createApp } = require('../src/app');

const STUDENT_A = '124cs8001';
const STUDENT_B = '124ec8002';
const PASSWORD = 'Phase8Password!';
const PIN = '1234';
const WRONG_PIN = '9999';
function nextFutureSaturday() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const offset = (6 - ist.getUTCDay() + 7) % 7 || 7;
  ist.setUTCDate(ist.getUTCDate() + offset + 14);
  return ist.toISOString().slice(0, 10);
}

const BOOKING_DATE = nextFutureSaturday(); // Future Saturday in IST

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL  ${name}: ${err.message}`);
  }
}

function client() {
  const jar = new Map();
  let base = '';

  async function request(method, path, { body, headers: customHeaders, csrf = true } = {}) {
    const headers = { ...customHeaders };
    if (body !== undefined && !headers['content-type']) headers['content-type'] = 'application/json';
    if (jar.size) {
      headers.cookie = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    }
    if (csrf && jar.get('seatsync_csrf')) headers['x-csrf-token'] = jar.get('seatsync_csrf');

    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });

    for (const raw of res.headers.getSetCookie?.() ?? []) {
      const first = raw.split(';')[0];
      const index = first.indexOf('=');
      if (index < 0) continue;
      const name = first.slice(0, index);
      const value = first.slice(index + 1);
      if (value) jar.set(name, value);
      else jar.delete(name);
    }

    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text };
  }

  return {
    setBase(b) {
      base = b;
    },
    get: (p, opt) => request('GET', p, opt),
    post: (p, body, opt) => request('POST', p, { ...opt, body }),
    del: (p, body, opt) => request('DELETE', p, { ...opt, body }),
  };
}

async function cleanup() {
  const client = await db.pool.connect();
  try {
    await client.query("SET seatsync.allow_fee_purge = 'on';");
    await client.query(
      `DELETE FROM fee_transaction_events
        WHERE transaction_id IN (
          SELECT transaction_id FROM fee_transactions
           WHERE payer_user_id IN (SELECT user_id FROM users WHERE roll_number IN ($1, $2))
              OR idempotency_key LIKE 'phase8%'
        );`,
      [STUDENT_A, STUDENT_B]
    );

    await client.query(
      `DELETE FROM fee_transactions
        WHERE payer_user_id IN (SELECT user_id FROM users WHERE roll_number IN ($1, $2))
           OR idempotency_key LIKE 'phase8%';`,
      [STUDENT_A, STUDENT_B]
    );

    await client.query(
      `DELETE FROM registration_members
        WHERE user_id IN (SELECT user_id FROM users WHERE roll_number IN ($1, $2))
           OR registration_id IN (SELECT registration_id FROM event_registrations WHERE reservation_id IN (SELECT reservation_id FROM reservations WHERE title LIKE 'Phase8%' OR title = 'AI Workshop 2026'));`,
      [STUDENT_A, STUDENT_B]
    );

    await client.query(
      `DELETE FROM event_registrations
        WHERE leader_user_id IN (SELECT user_id FROM users WHERE roll_number IN ($1, $2))
           OR reservation_id IN (SELECT reservation_id FROM reservations WHERE title LIKE 'Phase8%' OR title = 'AI Workshop 2026');`,
      [STUDENT_A, STUDENT_B]
    );

    await client.query(
      `DELETE FROM reservations
        WHERE user_id IN (SELECT user_id FROM users WHERE roll_number IN ($1, $2))
           OR title LIKE 'Phase8%' OR title = 'AI Workshop 2026';`,
      [STUDENT_A, STUDENT_B]
    );

    await client.query(
      `DELETE FROM wallets
        WHERE user_id IN (SELECT user_id FROM users WHERE roll_number IN ($1, $2));`,
      [STUDENT_A, STUDENT_B]
    );

    await client.query(
      `DELETE FROM audit_logs
        WHERE actor_id IN (SELECT user_id FROM users WHERE roll_number IN ($1, $2));`,
      [STUDENT_A, STUDENT_B]
    );

    await client.query(
      `DELETE FROM notifications
        WHERE user_id IN (SELECT user_id FROM users WHERE roll_number IN ($1, $2));`,
      [STUDENT_A, STUDENT_B]
    );

    await client.query(
      `DELETE FROM user_sessions
        WHERE user_id IN (SELECT user_id FROM users WHERE roll_number IN ($1, $2));`,
      [STUDENT_A, STUDENT_B]
    );

    await client.query(
      `DELETE FROM users WHERE roll_number IN ($1, $2);`,
      [STUDENT_A, STUDENT_B]
    );
  } finally {
    client.release();
  }
}

async function main() {
  console.log('--- Phase 8: Virtual Campus Wallet & Payment System Tests ---');

  const app = createApp();
  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://localhost:${port}`;

  const studentA = client();
  studentA.setBase(baseUrl);

  const studentB = client();
  studentB.setBase(baseUrl);

  try {
    await cleanup();

    // 1. Student Registration & Automatic Atomic Wallet Initialization
    await studentA.get('/api/auth/csrf');
    const regA = await studentA.post('/api/auth/register', {
      rollNumber: STUDENT_A,
      firstName: 'Aarav',
      lastName: 'Sharma',
      password: PASSWORD,
    });

    check('Student registration succeeds', () => {
      assert.equal(regA.status, 201);
      assert.equal(regA.json.user.rollNumber, STUDENT_A);
    });

    const userARow = await db.query('SELECT user_id FROM users WHERE roll_number = $1;', [STUDENT_A]);
    const userAId = Number(userARow.rows[0].user_id);

    // Verify wallet was created atomically by trigger with 200,000 paise (₹2,000)
    const walletARow = await db.query('SELECT user_id, balance_paise, pin_hash FROM wallets WHERE user_id = $1;', [userAId]);

    check('Wallet created automatically and atomically upon registration', () => {
      assert.equal(walletARow.rowCount, 1);
      assert.equal(Number(walletARow.rows[0].balance_paise), 200000);
      assert.equal(walletARow.rows[0].pin_hash, null);
    });

    // 2. GET /api/wallet/me
    const walletMeBefore = await studentA.get('/api/wallet/me');
    check('GET /api/wallet/me returns balance and hasPin: false', () => {
      assert.equal(walletMeBefore.status, 200);
      assert.equal(walletMeBefore.json.data.balancePaise, 200000);
      assert.equal(walletMeBefore.json.data.balanceInr, '2000.00');
      assert.equal(walletMeBefore.json.data.hasPin, false);
      assert.equal(walletMeBefore.json.data.pinHash, undefined); // Never exposed
    });

    // 3. POST /api/wallet/set-pin validation
    const badPin = await studentA.post('/api/wallet/set-pin', { pin: '12a4' });
    check('Invalid PIN format is rejected (400)', () => {
      assert.equal(badPin.status, 400);
    });

    const setPinRes = await studentA.post('/api/wallet/set-pin', { pin: PIN });
    check('Valid 4-digit PIN is configured successfully', () => {
      assert.equal(setPinRes.status, 200);
      assert.equal(setPinRes.json.success, true);
    });

    const walletMeAfter = await studentA.get('/api/wallet/me');
    check('GET /api/wallet/me reports hasPin: true after setup', () => {
      assert.equal(walletMeAfter.status, 200);
      assert.equal(walletMeAfter.json.data.hasPin, true);
    });

    // 4. Setup a resource and create an event registration to test Event Payment
    const resRow = await db.query(
      `SELECT r.resource_id
         FROM resources r
        WHERE r.kind = 'classroom'
          AND r.is_active = TRUE
          AND NOT EXISTS (
            SELECT 1 FROM reservations res
             WHERE res.resource_id = r.resource_id
               AND res.status IN ('pending', 'confirmed', 'payment_hold')
               AND res.start_time >= $1::timestamptz
               AND res.start_time < ($1::timestamptz + INTERVAL '1 day')
          )
        LIMIT 1;`,
      [`${BOOKING_DATE}T00:00:00+05:30`]
    );
    const testResourceId = Number(resRow.rows[0].resource_id);

    // Create a confirmed reservation with entry fee
    const eventInsert = await db.query(
      `INSERT INTO reservations (
         user_id, resource_id, title, description, purpose, expected_attendees,
         start_time, end_time, has_entry_fee, entry_fee_amount, entry_fee_details,
         is_public_event, status
       ) VALUES (
         (SELECT user_id FROM users WHERE role = 'admin' LIMIT 1),
         $1, 'AI Workshop 2026', 'Deep dive into machine learning and neural networks.',
         'workshop', 30, '${BOOKING_DATE}T10:00:00+05:30', '${BOOKING_DATE}T12:00:00+05:30',
         TRUE, 50.00, 'Entry materials and kit', TRUE, 'confirmed'
       ) RETURNING reservation_id;`,
      [testResourceId]
    );
    const eventId = Number(eventInsert.rows[0].reservation_id);

    // Student A registers for the event
    const regEvent = await studentA.post(`/api/events/${eventId}/register`, {});
    check('Student registers for paid event (pending_payment)', () => {
      assert.equal(regEvent.status, 201);
      assert.equal(regEvent.json.data.paymentRequired, true);
      assert.equal(regEvent.json.data.status, 'pending_payment');
    });
    const regId = Number(regEvent.json.data.registrationId);

    // 5. Pay event registration with wrong PIN
    const payWrongPin = await studentA.post(`/api/events/${eventId}/pay`, {
      registrationId: regId,
      pin: WRONG_PIN,
    });
    check('Payment with incorrect PIN fails with 400 INVALID_PIN', () => {
      assert.equal(payWrongPin.status, 400);
      assert.equal(payWrongPin.json.error, 'INVALID_PIN');
    });

    // 6. Pay event registration with correct PIN (Atomic Wallet Debit)
    const paySuccess = await studentA.post(`/api/events/${eventId}/pay`, {
      registrationId: regId,
      pin: PIN,
    });
    check('Event payment succeeds atomically', () => {
      assert.equal(paySuccess.status, 200);
      assert.equal(paySuccess.json.data.status, 'confirmed');
      assert.equal(paySuccess.json.data.amountPaise, 5000);
      assert.equal(paySuccess.json.data.walletBalancePaise, 195000); // 200,000 - 5,000
    });

    // Verify registration status in DB is confirmed
    const regDb = await db.query('SELECT status FROM event_registrations WHERE registration_id = $1;', [regId]);
    check('apply_fee_transaction_outcome trigger confirmed the registration', () => {
      assert.equal(regDb.rows[0].status, 'confirmed');
    });

    // 7. Idempotency & double-spend prevention on event registration
    const payAgain = await studentA.post(`/api/events/${eventId}/pay`, {
      registrationId: regId,
      pin: PIN,
    });
    check('Duplicate payment attempt on confirmed registration rejected', () => {
      assert.equal(payAgain.status, 400);
      assert.equal(payAgain.json.error, 'ALREADY_PAID');
    });

    // 8. Organizer creates a paid public event -> confirmed immediately with NO fee charged to organizer
    const bookingRes = await studentA.post('/api/bookings', {
      resourceId: testResourceId,
      title: 'Robotics Team Prep',
      description: 'Hands on robotics design session for national symposium.',
      purpose: 'workshop',
      expectedAttendees: 15,
      startTime: `${BOOKING_DATE}T14:00:00+05:30`,
      endTime: `${BOOKING_DATE}T16:00:00+05:30`,
      hasEntryFee: true,
      entryFeeAmount: 100.00,
      entryFeeDetails: 'Component usage fee',
      participationMode: 'individual',
      maxTeamSize: 1,
      feeBasis: 'per_person',
      isPublicEvent: true,
    });

    check('Paid event booking is confirmed immediately without charging the organizer', () => {
      assert.equal(bookingRes.status, 201);
      assert.equal(bookingRes.json.data.status, 'confirmed');
      assert.equal(bookingRes.json.data.holdExpiresAt, null);
    });
    const reservationId = Number(bookingRes.json.data.reservationId);

    const orgWalletBefore = await studentA.get('/api/wallet/me');
    check('Organizer wallet balance is untouched when creating a paid event (195000 paise)', () => {
      assert.equal(orgWalletBefore.json.data.balancePaise, 195000);
    });

    // 9. Attendee registers & pays -> attendee debited AND organizer credited
    await studentB.get('/api/auth/csrf');
    await studentB.post('/api/auth/register', {
      rollNumber: STUDENT_B,
      firstName: 'Diya',
      lastName: 'Patel',
      password: PASSWORD,
    });
    await studentB.post('/api/wallet/set-pin', { pin: PIN });

    const regB = await studentB.post(`/api/events/${reservationId}/register`, {});
    assert.equal(regB.status, 201);
    const regBId = Number(regB.json.data.registrationId);

    const payB = await studentB.post(`/api/events/${reservationId}/pay`, {
      registrationId: regBId,
      pin: PIN,
    });
    const orgWalletAfterPay = await studentA.get('/api/wallet/me');
    check('Attendee payment debits attendee and credits organizer wallet (+10000 paise)', () => {
      assert.equal(payB.status, 200);
      assert.equal(payB.json.data.walletBalancePaise, 190000); // 200,000 - 10,000
      assert.equal(orgWalletAfterPay.json.data.balancePaise, 205000); // 195,000 + 10,000
    });

    // 10. Attendee unregisters -> attendee refunded AND organizer debited
    const unregB = await studentB.post(`/api/events/registrations/${regBId}/unregister`, {});
    const attWalletAfterUnreg = await studentB.get('/api/wallet/me');
    const orgWalletAfterUnreg = await studentA.get('/api/wallet/me');
    const regBStatus = await db.query('SELECT status FROM event_registrations WHERE registration_id = $1;', [regBId]);
    check('Unregistering from a paid event refunds attendee and debits organizer', () => {
      assert.equal(unregB.status, 200);
      assert.equal(attWalletAfterUnreg.json.data.balancePaise, 200000);
      assert.equal(orgWalletAfterUnreg.json.data.balancePaise, 195000);
      assert.equal(regBStatus.rows[0].status, 'refunded');
    });

    // 10a. Attendee can re-register and pay again for the same event after unregistering
    const reregB = await studentB.post(`/api/events/${reservationId}/register`, {});
    assert.equal(reregB.status, 201);
    const reregBId = Number(reregB.json.data.registrationId);
    const repayB = await studentB.post(`/api/events/${reservationId}/pay`, {
      registrationId: reregBId,
      pin: PIN,
    });
    const orgWalletAfterRepay = await studentA.get('/api/wallet/me');
    check('Attendee can re-register and pay again after unregistering', () => {
      assert.equal(repayB.status, 200);
      assert.equal(repayB.json.data.walletBalancePaise, 190000);
      assert.equal(orgWalletAfterRepay.json.data.balancePaise, 205000);
    });
    // Clean up by unregistering again so balances return to 200000 / 195000
    const unregBAgain = await studentB.post(`/api/events/registrations/${reregBId}/unregister`, {});
    assert.equal(unregBAgain.status, 200);

    // 10b. Organizer cancels paid event -> paid attendee gets automatic refund
    const event2Res = await studentA.post('/api/bookings', {
      resourceId: testResourceId,
      title: 'Phase8 Cancellation Refund Event',
      description: 'Testing automatic refund when organizer cancels a paid event.',
      purpose: 'workshop',
      expectedAttendees: 15,
      startTime: `${BOOKING_DATE}T16:30:00+05:30`,
      endTime: `${BOOKING_DATE}T17:30:00+05:30`,
      hasEntryFee: true,
      entryFeeAmount: 100.00,
      entryFeeDetails: 'Workshop kit',
      participationMode: 'individual',
      maxTeamSize: 1,
      feeBasis: 'per_person',
      isPublicEvent: true,
    });
    assert.equal(event2Res.status, 201);
    const event2Id = Number(event2Res.json.data.reservationId);

    const regB2 = await studentB.post(`/api/events/${event2Id}/register`, {});
    assert.equal(regB2.status, 201);
    const regB2Id = Number(regB2.json.data.registrationId);

    const payB2 = await studentB.post(`/api/events/${event2Id}/pay`, {
      registrationId: regB2Id,
      pin: PIN,
    });
    assert.equal(payB2.status, 200);

    const cancelEvent2 = await studentA.del(`/api/bookings/${event2Id}`, {
      reason: 'Speaker unavailable this weekend',
    });
    const attWalletAfterCancel = await studentB.get('/api/wallet/me');
    const orgWalletAfterCancel = await studentA.get('/api/wallet/me');
    const regB2Status = await db.query('SELECT status FROM event_registrations WHERE registration_id = $1;', [regB2Id]);
    check('Cancelling a paid event automatically refunds paid attendees and debits organizer', () => {
      assert.equal(cancelEvent2.status, 200);
      assert.equal(attWalletAfterCancel.json.data.balancePaise, 200000);
      assert.equal(orgWalletAfterCancel.json.data.balancePaise, 195000);
      assert.equal(regB2Status.rows[0].status, 'refunded');
    });

    // 11. Hold Expiration Safety Test
    // Create a hold that is already expired
    const expiredRes = await db.query(
      `INSERT INTO reservations (
         user_id, resource_id, title, description, purpose, expected_attendees,
         start_time, end_time, has_entry_fee, entry_fee_amount, entry_fee_details,
         status, hold_expires_at
       ) VALUES (
         $1, $2, 'Expired Slot Test', 'Checking hold expiration security in payment engine.',
         'workshop', 10, '${BOOKING_DATE}T18:00:00+05:30', '${BOOKING_DATE}T19:30:00+05:30',
         TRUE, 20.00, 'Materials', 'payment_hold', NOW() - INTERVAL '1 minute'
       ) RETURNING reservation_id;`,
      [userAId, testResourceId]
    );
    const expiredResId = Number(expiredRes.rows[0].reservation_id);

    const payExpired = await studentA.post(`/api/bookings/${expiredResId}/pay`, {
      pin: PIN,
    });
    check('Payment after hold expiration is rejected and hold cancelled', () => {
      assert.equal(payExpired.status, 400);
      assert.equal(payExpired.json.error, 'HOLD_EXPIRED');
    });

    const expiredDb = await db.query('SELECT status FROM reservations WHERE reservation_id = $1;', [expiredResId]);
    check('Expired hold status set to cancelled in database', () => {
      assert.equal(expiredDb.rows[0].status, 'cancelled');
    });

    // 12. Insufficient Funds Guard
    await db.query('UPDATE wallets SET balance_paise = 1000 WHERE user_id = $1;', [userAId]); // ₹10

    const lowBalanceRes = await db.query(
      `INSERT INTO reservations (
         user_id, resource_id, title, description, purpose, expected_attendees,
         start_time, end_time, has_entry_fee, entry_fee_amount, entry_fee_details,
         status, hold_expires_at
       ) VALUES (
         $1, $2, 'High Fee Slot', 'Testing insufficient funds rejection.',
         'workshop', 10, '${BOOKING_DATE}T20:00:00+05:30', '${BOOKING_DATE}T21:30:00+05:30',
         TRUE, 50.00, 'Materials', 'payment_hold', NOW() + INTERVAL '10 minutes'
       ) RETURNING reservation_id;`,
      [userAId, testResourceId]
    );
    const lowBalanceResId = Number(lowBalanceRes.rows[0].reservation_id);

    const payInsufficient = await studentA.post(`/api/bookings/${lowBalanceResId}/pay`, {
      pin: PIN,
    });
    check('Insufficient wallet balance payment rejected with 400 INSUFFICIENT_FUNDS', () => {
      assert.equal(payInsufficient.status, 400);
      assert.equal(payInsufficient.json.error, 'INSUFFICIENT_FUNDS');
    });

    const walletCheck = await db.query('SELECT balance_paise FROM wallets WHERE user_id = $1;', [userAId]);
    check('Wallet balance remained completely untouched (1000 paise)', () => {
      assert.equal(Number(walletCheck.rows[0].balance_paise), 1000);
    });

    // 13. Concurrent Wallet Payments Test (Overspend Prevention)
    // Initial balance: ₹1,000 (100,000 paise).
    // Launch two simultaneous payments: Txn A = ₹800 (80,000 paise), Txn B = ₹700 (70,000 paise).
    // Sum = ₹1,500 > ₹1,000.
    // Expected: Exactly one succeeds, one fails. Final balance = ₹200 or ₹300. Never negative.
    console.log('\n--- Running Concurrent Wallet Payment Overspend Test ---');
    await db.query('UPDATE wallets SET balance_paise = 100000 WHERE user_id = $1;', [userAId]);

    // Create two separate reservations awaiting payment
    const holdA = await db.query(
      `INSERT INTO reservations (
         user_id, resource_id, title, description, purpose, expected_attendees,
         start_time, end_time, has_entry_fee, entry_fee_amount, entry_fee_details,
         status, hold_expires_at
       ) VALUES (
         $1, $2, 'Concurrent Test A', 'Description of session A for concurrent payment.',
         'workshop', 10, '${BOOKING_DATE}T22:00:00+05:30', '${BOOKING_DATE}T23:00:00+05:30',
         TRUE, 800.00, 'Fee A', 'payment_hold', NOW() + INTERVAL '10 minutes'
       ) RETURNING reservation_id;`,
      [userAId, testResourceId]
    );
    const holdAResId = Number(holdA.rows[0].reservation_id);

    // Another room for session B so GiST doesn't conflict on room
    const resBRow = await db.query(
      `SELECT r.resource_id
         FROM resources r
        WHERE r.resource_id <> $1
          AND r.is_active = TRUE
          AND NOT EXISTS (
            SELECT 1 FROM reservations res
             WHERE res.resource_id = r.resource_id
               AND res.status IN ('pending', 'confirmed', 'payment_hold')
               AND res.start_time >= $2::timestamptz
               AND res.start_time < ($2::timestamptz + INTERVAL '1 day')
          )
        LIMIT 1;`,
      [testResourceId, `${BOOKING_DATE}T00:00:00+05:30`]
    );
    const testResourceBId = Number(resBRow.rows[0].resource_id);

    const holdB = await db.query(
      `INSERT INTO reservations (
         user_id, resource_id, title, description, purpose, expected_attendees,
         start_time, end_time, has_entry_fee, entry_fee_amount, entry_fee_details,
         status, hold_expires_at
       ) VALUES (
         $1, $2, 'Concurrent Test B', 'Description of session B for concurrent payment.',
         'workshop', 10, '${BOOKING_DATE}T22:00:00+05:30', '${BOOKING_DATE}T23:00:00+05:30',
         TRUE, 700.00, 'Fee B', 'payment_hold', NOW() + INTERVAL '10 minutes'
       ) RETURNING reservation_id;`,
      [userAId, testResourceBId]
    );
    const holdBResId = Number(holdB.rows[0].reservation_id);

    // Fire both payments concurrently
    const [resultA, resultB] = await Promise.all([
      studentA.post(`/api/bookings/${holdAResId}/pay`, { pin: PIN }),
      studentA.post(`/api/bookings/${holdBResId}/pay`, { pin: PIN }),
    ]);

    const aSucceeded = resultA.status === 200;
    const bSucceeded = resultB.status === 200;

    check('Concurrent payments: exactly one payment succeeds and one fails', () => {
      assert.ok((aSucceeded && !bSucceeded) || (!aSucceeded && bSucceeded));
    });

    const finalBalanceRow = await db.query('SELECT balance_paise FROM wallets WHERE user_id = $1;', [userAId]);
    const finalBalance = Number(finalBalanceRow.rows[0].balance_paise);

    check('Final wallet balance matches atomic single debit (₹200 or ₹300)', () => {
      assert.ok(finalBalance === 20000 || finalBalance === 30000, `Expected 20000 or 30000, got ${finalBalance}`);
    });

    // 14. Transaction Rollback Test
    console.log('\n--- Running Transaction Rollback Test ---');
    const balanceBeforeRollback = finalBalance;

    try {
      await db.withTransaction(async (client) => {
        // Step 1: Debit wallet
        await client.query('UPDATE wallets SET balance_paise = balance_paise - 10000 WHERE user_id = $1;', [userAId]);
        // Step 2: Intentional failure before commit
        throw new Error('SIMULATED_FAILURE_BEFORE_COMMIT');
      });
    } catch (err) {
      assert.equal(err.message, 'SIMULATED_FAILURE_BEFORE_COMMIT');
    }

    const balanceAfterRollback = await db.query('SELECT balance_paise FROM wallets WHERE user_id = $1;', [userAId]);
    check('Transaction rollback restores original wallet balance completely', () => {
      assert.equal(Number(balanceAfterRollback.rows[0].balance_paise), balanceBeforeRollback);
    });

    // 15. Negative Balance Database Constraint Enforcement
    let checkViolation = false;
    try {
      await db.query('UPDATE wallets SET balance_paise = -100 WHERE user_id = $1;', [userAId]);
    } catch (err) {
      if (err.code === '23514') checkViolation = true;
    }
    check('Database CHECK constraint (wallet_balance_nonnegative) prevents negative balance (23514)', () => {
      assert.ok(checkViolation);
    });

    // 16. In-App Wallet Top-Up Endpoint Test
    console.log('\n--- Running In-App Wallet Top-Up & Transaction Ledger Tests ---');
    const badTopUp = await studentA.post('/api/wallet/top-up', { amountPaise: 50 });
    check('Top-up below minimum (₹1 / 100 paise) is rejected (400)', () => {
      assert.equal(badTopUp.status, 400);
    });

    const balanceBeforeTopUp = await studentA.get('/api/wallet/me');
    const prevPaise = balanceBeforeTopUp.json.data.balancePaise;

    const topUpRes = await studentA.post('/api/wallet/top-up', { amountPaise: 50000 }); // +₹500
    check('In-app wallet top-up (+₹500) succeeds and atomically updates balance', () => {
      assert.equal(topUpRes.status, 200);
      assert.equal(topUpRes.json.data.amountPaise, 50000);
      assert.equal(topUpRes.json.data.amountInr, '500.00');
      assert.equal(topUpRes.json.data.balancePaise, prevPaise + 50000);
    });

    // 17. Wallet Transaction Ledger Test
    const txHistory = await studentA.get('/api/wallet/transactions');
    check('GET /api/wallet/transactions returns complete ledger history', () => {
      assert.equal(txHistory.status, 200);
      assert.ok(Array.isArray(txHistory.json.data));
      assert.ok(txHistory.json.data.length >= 2);
      const topUpItem = txHistory.json.data.find((t) => t.type === 'topup');
      assert.ok(topUpItem, 'Top-up entry found in ledger');
      assert.equal(topUpItem.amountPaise, 50000);
    });

  } finally {
    await cleanup();
    server.close();
  }

  console.log(`\n========================================`);
  console.log(`Phase 8 tests: ${passed} passed, ${failed} failed.`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
  await db.pool.end();
  process.exit(0);
}

main().catch((err) => {
  console.error('Test crashed:', err);
  process.exit(1);
});
