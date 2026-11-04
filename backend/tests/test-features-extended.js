const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const config = require('../src/config/env');
const db = require('../src/config/db');

function client() {
  let cookies = [];
  let csrfToken = null;
  let base = '';

  return {
    setBase(b) {
      base = b;
    },
    async csrf() {
      const res = await fetch(`${base}/api/auth/csrf`);
      const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
      cookies = setCookies.map((c) => c.split(';')[0]);
      const data = await res.json();
      csrfToken = data.csrfToken;
      return csrfToken;
    },
    async request(method, path, { body, headers = {} } = {}) {
      const h = { ...headers };
      if (csrfToken && !['GET', 'HEAD'].includes(method.toUpperCase())) {
        h['x-csrf-token'] = csrfToken;
      }
      if (cookies.length) {
        h['cookie'] = cookies.join('; ');
      }
      let payload = body;
      if (body && typeof body === 'object' && !Buffer.isBuffer(body)) {
        h['content-type'] = 'application/json';
        payload = JSON.stringify(body);
      }
      const res = await fetch(`${base}${path}`, {
        method,
        headers: h,
        body: payload,
      });
      const newCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
      for (const nc of newCookies) {
        const nameVal = nc.split(';')[0];
        const name = nameVal.split('=')[0];
        cookies = cookies.filter((c) => !c.startsWith(`${name}=`));
        cookies.push(nameVal);
      }
      let json = null;
      const text = await res.text();
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
      return { status: res.status, body: json, rawText: text };
    },
  };
}

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}:`, err.message);
    failed++;
  }
}

const TEST_RESOURCE_CODE = 'EXT-LAB-99';
const TEST_EQUIPMENT_NAME = 'Extended Testing Oscilloscope';
const STUDENT_ROLL = '124cs0888';
const BOOKING_DATE = '2026-11-14'; // Saturday

async function cleanup() {
  const u = await db.query('SELECT user_id FROM users WHERE roll_number = $1;', [STUDENT_ROLL]);
  if (u.rowCount) {
    const uid = u.rows[0].user_id;
    await db.query('DELETE FROM notifications WHERE user_id = $1;', [uid]);
    await db.query('DELETE FROM audit_logs WHERE actor_id = $1;', [uid]);
    await db.query('DELETE FROM equipment_loans WHERE user_id = $1;', [uid]);
    await db.query('DELETE FROM reservations WHERE user_id = $1;', [uid]);
    await db.query('DELETE FROM users WHERE user_id = $1;', [uid]);
  }

  const res = await db.query('SELECT resource_id FROM resources WHERE code = $1;', [TEST_RESOURCE_CODE]);
  if (res.rowCount) {
    const rid = res.rows[0].resource_id;
    await db.query('DELETE FROM resource_maintenance WHERE resource_id = $1;', [rid]);
    await db.query('DELETE FROM resource_images WHERE resource_id = $1;', [rid]);
    await db.query('DELETE FROM reservations WHERE resource_id = $1;', [rid]);
    await db.query("DELETE FROM audit_logs WHERE entity_type = 'resource' AND entity_id = $1;", [rid]);
    await db.query('DELETE FROM resources WHERE resource_id = $1;', [rid]);
  }

  const eq = await db.query('SELECT equipment_id FROM equipment WHERE name = $1;', [TEST_EQUIPMENT_NAME]);
  if (eq.rowCount) {
    const eid = eq.rows[0].equipment_id;
    await db.query('DELETE FROM equipment_loans WHERE equipment_id = $1;', [eid]);
    await db.query('DELETE FROM equipment WHERE equipment_id = $1;', [eid]);
  }
}

(async () => {
  await cleanup();

  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const student = client();
  student.setBase(baseUrl);
  const admin = client();
  admin.setBase(baseUrl);

  try {
    // 1. Setup Student
    await student.csrf();
    const studentReg = await student.request('POST', '/api/auth/register', {
      body: {
        rollNumber: STUDENT_ROLL,
        firstName: 'Ext',
        lastName: 'Tester',
        password: 'Password123!',
      },
    });
    assert.equal(studentReg.status, 201);
    check('Student user registered successfully', () => {});
    const studentId = studentReg.body.user.userId;

    // 2. Sign In Admin
    await admin.csrf();
    const adminLogin = await admin.request('POST', '/api/auth/login', {
      body: {
        identifier: config.ADMIN_EMAIL,
        password: config.ADMIN_PASSWORD,
      },
    });
    assert.equal(adminLogin.status, 200);
    check('Admin signed in successfully', () => {});

    // 3. Admin Resource Management: Create Resource
    const createRes = await admin.request('POST', '/api/admin/resources', {
      body: {
        code: TEST_RESOURCE_CODE,
        name: 'Extended Testing Robotics Lab',
        blockCode: 'CS',
        floor: 2,
        kind: 'lab',
        capacity: 40,
        minOccupancy: 1,
        description: 'Facility for testing resource lifecycle and auto-maintenance cancellations',
      },
    });
    check('Admin creates new resource facility', () => {
      assert.equal(createRes.status, 201);
      assert.ok(createRes.body.data.resourceId > 0);
    });
    const testResourceId = createRes.body.data.resourceId;

    // 4. Student creates booking on this resource
    const bookRes = await student.request('POST', '/api/bookings', {
      body: {
        resourceId: testResourceId,
        title: 'Robotics sensor test meeting',
        description: 'Demonstrating automated cancellation when maintenance is scheduled',
        purpose: 'club_activity',
        expectedAttendees: 15,
        startTime: new Date(`${BOOKING_DATE}T10:00:00+05:30`).toISOString(),
        endTime: new Date(`${BOOKING_DATE}T12:00:00+05:30`).toISOString(),
        hasEntryFee: false,
        isCreditBearing: false,
      },
    });
    check('Student successfully books slot on facility', () => {
      assert.equal(bookRes.status, 201);
      assert.ok(bookRes.body.data.reservationId > 0);
    });
    const reservationId = bookRes.body.data.reservationId;

    // 5. Admin schedules maintenance overlapping the booking (10:00 to 12:00)
    const maintRes = await admin.request('POST', '/api/admin/maintenance', {
      body: {
        resourceId: testResourceId,
        startTime: new Date(`${BOOKING_DATE}T09:30:00+05:30`).toISOString(),
        endTime: new Date(`${BOOKING_DATE}T12:30:00+05:30`).toISOString(),
        reason: 'Emergency power backup installation and electrical wiring check',
      },
    });
    check('Admin schedules maintenance window and reports auto-cancelled bookings', () => {
      assert.equal(maintRes.status, 201);
      assert.equal(maintRes.body.data.cancelledBookings, 1);
    });
    const maintenanceId = maintRes.body.data.maintenanceId;

    // Verify the student booking is now cancelled
    const bookingCheck = await db.query('SELECT status, cancellation_reason FROM reservations WHERE reservation_id = $1;', [reservationId]);
    check('Overlapping reservation is automatically cancelled with reason', () => {
      assert.equal(bookingCheck.rows[0].status, 'cancelled');
      assert.ok(bookingCheck.rows[0].cancellation_reason.includes('Cancelled due to scheduled maintenance'));
    });

    // Verify notification was sent to student
    const notifCheck = await db.query("SELECT title, body FROM notifications WHERE user_id = $1 AND type = 'booking_cancelled';", [studentId]);
    check('Notification is delivered to affected student', () => {
      assert.ok(notifCheck.rowCount >= 1);
      assert.ok(notifCheck.rows[0].title.includes('maintenance'));
    });

    // Remove maintenance window
    const delMaint = await admin.request('DELETE', `/api/admin/maintenance/${maintenanceId}`);
    check('Admin removes maintenance window', () => {
      assert.equal(delMaint.status, 200);
    });

    // 6. Admin Delete Resource
    const delRes = await admin.request('DELETE', `/api/admin/resources/${testResourceId}`);
    check('Admin can delete campus resource facility', () => {
      assert.equal(delRes.status, 200);
    });

    const resCheck = await db.query('SELECT resource_id FROM resources WHERE resource_id = $1;', [testResourceId]);
    check('Resource is cleanly deleted from database', () => {
      assert.equal(resCheck.rowCount, 0);
    });

    // 7. Admin Equipment Management: Add Equipment
    const createEquip = await admin.request('POST', '/api/admin/equipment', {
      body: {
        name: TEST_EQUIPMENT_NAME,
        category: 'electronics',
        description: 'High frequency digital storage oscilloscope for hardware prototyping',
        totalQuantity: 5,
      },
    });
    check('Admin can add new equipment item', () => {
      assert.equal(createEquip.status, 201);
      assert.ok(createEquip.body.data.equipmentId > 0);
    });
    const equipId = createEquip.body.data.equipmentId;

    // 8. Student Equipment Borrowing Flow
    const dueAt = new Date(Date.now() + 3 * 86400000).toISOString();
    const borrowRes = await student.request('POST', '/api/equipment/loans', {
      body: {
        equipmentId: equipId,
        quantity: 2,
        purpose: 'Lab circuit testing for embedded system design',
        dueAt,
      },
    });
    check('Student can borrow equipment with quantity, purpose, and due date', () => {
      assert.equal(borrowRes.status, 201);
      assert.ok(borrowRes.body.data.loanId > 0);
    });
    const loanId = borrowRes.body.data.loanId;

    // Check available quantity is decremented
    const stockCheck = await db.query('SELECT available_quantity FROM equipment WHERE equipment_id = $1;', [equipId]);
    check('Equipment available stock decrements by borrowed quantity (5 - 2 = 3)', () => {
      assert.equal(stockCheck.rows[0].available_quantity, 3);
    });

    // Verify admin cannot delete equipment while active loans exist
    const blockedDelete = await admin.request('DELETE', `/api/admin/equipment/${equipId}`);
    check('Admin cannot delete equipment with active loans (400)', () => {
      assert.equal(blockedDelete.status, 400);
    });

    // Student returns the equipment loan
    const returnRes = await student.request('POST', `/api/equipment/loans/${loanId}/return`);
    check('Student can return equipment loan', () => {
      assert.equal(returnRes.status, 200);
    });

    // Check available quantity is restored
    const stockRestored = await db.query('SELECT available_quantity FROM equipment WHERE equipment_id = $1;', [equipId]);
    check('Equipment available stock is fully restored after return (3 + 2 = 5)', () => {
      assert.equal(stockRestored.rows[0].available_quantity, 5);
    });

    // 9. Admin Removes Equipment
    const delEquip = await admin.request('DELETE', `/api/admin/equipment/${equipId}`);
    check('Admin can remove equipment once all loans are returned', () => {
      assert.equal(delEquip.status, 200);
    });

  } finally {
    await cleanup();
    server.close();
    await db.pool.end();
  }

  console.log(`\n${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((err) => {
  console.error('\nFatal test crash:', err);
  process.exit(1);
});

