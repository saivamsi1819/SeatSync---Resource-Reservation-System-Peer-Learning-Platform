/**
 * Phase 3 integration test: catalogue, availability, booking, conflict rules,
 * ownership, cancellation, and admin resource creation.
 *
 *   npm run test:phase3
 */
const assert = require('node:assert/strict');

const config = require('../src/config/env');
const db = require('../src/config/db');
const { createApp } = require('../src/app');

const ROLL_A = '124cs9201';
const ROLL_B = '124ec9202';
const PASSWORD = 'Phase3Pass!';
const BOOKING_DATE = '2026-11-07'; // Saturday
const TEST_RESOURCE_CODE = 'TEST-ROOM-1';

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

  async function request(method, path, { body, csrf = true } = {}) {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (jar.size) {
      headers.cookie = [...jar.entries()].map(([key, value]) => `${key}=${value}`).join('; ');
    }
    if (csrf && jar.get('seatsync_csrf')) headers['x-csrf-token'] = jar.get('seatsync_csrf');

    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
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
      json = text;
    }
    return { status: res.status, body: json };
  }

  return {
    setBase(value) {
      base = value;
    },
    request,
    async csrf() {
      return request('GET', '/api/auth/csrf');
    },
  };
}

function iso(date, time) {
  return new Date(`${date}T${time}:00+05:30`).toISOString();
}

async function cleanup() {
  const ids = await db.query('SELECT user_id FROM users WHERE roll_number = ANY($1);', [
    [ROLL_A, ROLL_B],
  ]);
  const userIds = ids.rows.map((row) => row.user_id);

  if (userIds.length) {
    await db.query(
      `DELETE FROM notifications WHERE user_id = ANY($1::bigint[]);`,
      [userIds]
    );
    await db.query(
      `DELETE FROM audit_logs
        WHERE actor_id = ANY($1::bigint[])
           OR (entity_type = 'reservation'
               AND entity_id IN (SELECT reservation_id FROM reservations WHERE user_id = ANY($1::bigint[])));`,
      [userIds]
    );
    await db.query('DELETE FROM reservations WHERE user_id = ANY($1::bigint[]);', [userIds]);
    await db.query('DELETE FROM users WHERE user_id = ANY($1::bigint[]);', [userIds]);
  }

  const resource = await db.query('SELECT resource_id FROM resources WHERE code = $1;', [
    TEST_RESOURCE_CODE,
  ]);
  if (resource.rowCount) {
    await db.query(
      `DELETE FROM audit_logs WHERE entity_type = 'resource' AND entity_id = $1;`,
      [resource.rows[0].resource_id]
    );
    await db.query('DELETE FROM resources WHERE code = $1;', [TEST_RESOURCE_CODE]);
  }
}

(async () => {
  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const studentA = client();
  const studentB = client();
  const admin = client();
  studentA.setBase(baseUrl);
  studentB.setBase(baseUrl);
  admin.setBase(baseUrl);

  try {
    await cleanup();
    await studentA.csrf();
    await studentB.csrf();
    await admin.csrf();

    const registerA = await studentA.request('POST', '/api/auth/register', {
      body: {
        firstName: 'Aarav',
        middleName: 'Kumar',
        lastName: 'Rao',
        rollNumber: ROLL_A,
        password: PASSWORD,
      },
    });
    const registerB = await studentB.request('POST', '/api/auth/register', {
      body: {
        firstName: 'Bhavya',
        middleName: '',
        lastName: 'Nair',
        rollNumber: ROLL_B,
        password: PASSWORD,
      },
    });

    check('two students register with name parts', () => {
      assert.equal(registerA.status, 201);
      assert.equal(registerA.body.user.firstName, 'Aarav');
      assert.equal(registerA.body.user.middleName, 'Kumar');
      assert.equal(registerA.body.user.fullName, 'Aarav Kumar Rao');
      assert.equal(registerB.status, 201);
    });

    const resources = await studentA.request('GET', '/api/resources');
    check('catalogue returns the seeded resources', () => {
      assert.equal(resources.status, 200);
      assert.ok(resources.body.count >= 25);
      assert.ok(resources.body.data.every((resource) => resource.isActive));
    });

    const cs101 = resources.body.data.find((resource) => resource.code === 'CS-101');
    const seminar = resources.body.data.find((resource) => resource.code === 'SH-KRISHNA');
    check('catalogue includes CS-101 and Krishna hall', () => {
      assert.ok(cs101);
      assert.ok(seminar);
      assert.equal(seminar.minOccupancy, 151);
    });

    const detail = await studentA.request('GET', `/api/resources/${cs101.resourceId}`);
    check('resource detail loads', () => {
      assert.equal(detail.status, 200);
      assert.equal(detail.body.data.code, 'CS-101');
      assert.ok(Array.isArray(detail.body.data.amenities));
    });

    const freeSchedule = await studentA.request(
      'GET',
      `/api/resources/${cs101.resourceId}/schedule?date=${BOOKING_DATE}`
    );
    check('availability loads for a date', () => {
      assert.equal(freeSchedule.status, 200);
      assert.equal(freeSchedule.body.data.reservations.length, 0);
    });

    const bookingA = await studentA.request('POST', '/api/bookings', {
      body: {
        resourceId: cs101.resourceId,
        title: 'Phase 3 systems workshop',
        description: 'A hands-on workshop covering systems programming and debugging.',
        purpose: 'workshop',
        expectedAttendees: 30,
        startTime: iso(BOOKING_DATE, '10:00'),
        endTime: iso(BOOKING_DATE, '12:00'),
        hasEntryFee: false,
        participationMode: 'individual',
        maxTeamSize: 1,
        feeBasis: 'per_person',
      },
    });
    check('weekend booking is confirmed', () => {
      assert.equal(bookingA.status, 201);
      assert.equal(bookingA.body.data.resource.code, 'CS-101');
      assert.equal(bookingA.body.data.status, 'confirmed');
    });

    const myBookings = await studentA.request('GET', '/api/bookings/my');
    check('my bookings returns the booking', () => {
      assert.equal(myBookings.status, 200);
      assert.equal(myBookings.body.count, 1);
      assert.equal(myBookings.body.data[0].title, 'Phase 3 systems workshop');
    });

    const busySchedule = await studentA.request(
      'GET',
      `/api/resources/${cs101.resourceId}/schedule?date=${BOOKING_DATE}`
    );
    check('availability reflects the booking', () => {
      assert.equal(busySchedule.body.data.reservations.length, 1);
    });

    const overlap = await studentB.request('POST', '/api/bookings', {
      body: {
        resourceId: cs101.resourceId,
        title: 'Overlapping event',
        description: 'This booking should be rejected because the slot is already taken.',
        purpose: 'event',
        expectedAttendees: 10,
        startTime: iso(BOOKING_DATE, '11:00'),
        endTime: iso(BOOKING_DATE, '13:00'),
        participationMode: 'individual',
        maxTeamSize: 1,
        feeBasis: 'per_person',
      },
    });
    check('overlapping booking is rejected with 409', () => {
      assert.equal(overlap.status, 409);
      assert.equal(overlap.body.error, 'BOOKING_CONFLICT');
    });

    const weekday = await studentB.request('POST', '/api/bookings', {
      body: {
        resourceId: cs101.resourceId,
        title: 'Weekday attempt',
        description: 'This booking should be rejected because it is not a weekend.',
        purpose: 'event',
        expectedAttendees: 10,
        startTime: iso('2026-11-09', '10:00'),
        endTime: iso('2026-11-09', '12:00'),
        participationMode: 'individual',
        maxTeamSize: 1,
        feeBasis: 'per_person',
      },
    });
    check('weekday booking is rejected', () => {
      assert.equal(weekday.status, 400);
      assert.equal(weekday.body.error, 'WEEKEND_ONLY');
    });

    const tooLong = await studentB.request('POST', '/api/bookings', {
      body: {
        resourceId: cs101.resourceId,
        title: 'Five hour attempt',
        description: 'This booking should be rejected because it exceeds four hours.',
        purpose: 'event',
        expectedAttendees: 10,
        startTime: iso(BOOKING_DATE, '13:00'),
        endTime: iso(BOOKING_DATE, '18:00'),
        participationMode: 'individual',
        maxTeamSize: 1,
        feeBasis: 'per_person',
      },
    });
    check('booking over four hours is rejected', () => {
      assert.equal(tooLong.status, 400);
      assert.equal(tooLong.body.error, 'INVALID_DURATION');
    });

    const underOccupancy = await studentB.request('POST', '/api/bookings', {
      body: {
        resourceId: seminar.resourceId,
        title: 'Small seminar attempt',
        description: 'This booking should be rejected because Krishna needs 151 attendees.',
        purpose: 'event',
        expectedAttendees: 100,
        startTime: iso(BOOKING_DATE, '14:00'),
        endTime: iso(BOOKING_DATE, '16:00'),
        participationMode: 'individual',
        maxTeamSize: 1,
        feeBasis: 'per_person',
      },
    });
    check('seminar minimum occupancy is enforced', () => {
      assert.equal(underOccupancy.status, 400);
      assert.equal(underOccupancy.body.error, 'MIN_OCCUPANCY');
    });

    const bookingB = await studentB.request('POST', '/api/bookings', {
      body: {
        resourceId: cs101.resourceId,
        title: 'Bhavya follow-up session',
        description: 'A separate booking after the required changeover window.',
        purpose: 'class',
        expectedAttendees: 12,
        startTime: iso(BOOKING_DATE, '12:15'),
        endTime: iso(BOOKING_DATE, '13:15'),
        participationMode: 'individual',
        maxTeamSize: 1,
        feeBasis: 'per_person',
      },
    });
    check('booking after the 15-minute changeover succeeds', () => {
      assert.equal(bookingB.status, 201);
    });

    const unauthorizedCancel = await studentA.request(
      'DELETE',
      `/api/bookings/${bookingB.body.data.reservationId}`,
      { body: { reason: 'Trying to cancel another student booking' } }
    );
    check('students cannot cancel another student booking', () => {
      assert.equal(unauthorizedCancel.status, 403);
    });

    const cancelA = await studentA.request(
      'DELETE',
      `/api/bookings/${bookingA.body.data.reservationId}`,
      { body: { reason: 'Workshop postponed to next semester' } }
    );
    check('owner can cancel with a reason', () => {
      assert.equal(cancelA.status, 200);
    });

    const image = await fetch(`${baseUrl}/api/resources/${cs101.resourceId}/image`);
    check('missing image returns a clean 404', () => {
      assert.equal(image.status, 404);
    });

    const adminLogin = await admin.request('POST', '/api/auth/login', {
      body: { identifier: config.ADMIN_EMAIL, password: config.ADMIN_PASSWORD },
    });
    check('admin can sign in', () => {
      assert.equal(adminLogin.status, 200);
      assert.equal(adminLogin.body.user.role, 'admin');
    });

    const createResource = await admin.request('POST', '/api/admin/resources', {
      body: {
        code: TEST_RESOURCE_CODE,
        name: 'Phase 3 Test Room',
        blockCode: 'CS',
        floor: 1,
        kind: 'classroom',
        capacity: 30,
        minOccupancy: 1,
        description: 'Temporary resource created by the Phase 3 integration test.',
      },
    });
    check('admin can create a resource', () => {
      assert.equal(createResource.status, 201);
      assert.equal(createResource.body.data.code, TEST_RESOURCE_CODE);
    });

    const adminBookings = await admin.request('GET', '/api/admin/bookings');
    check('admin can list all bookings', () => {
      assert.equal(adminBookings.status, 200);
      assert.ok(adminBookings.body.count >= 1);
      assert.ok(adminBookings.body.data[0].owner);
    });
  } finally {
    await cleanup();
    await new Promise((resolve) => server.close(resolve));
    await db.close();
    console.log(`\n${passed} passed, ${failed} failed.`);
    process.exit(failed === 0 ? 0 : 1);
  }
})().catch(async (err) => {
  console.error('Phase 3 test crashed:', err);
  try {
    await cleanup();
  } catch {}
  try {
    await db.close();
  } catch {}
  process.exit(1);
});
