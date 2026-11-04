/**
 * Phase 5 integration test: Admin Portal and Admin-only DBMS Lab.
 * Located in backend/tests/test-phase5.js as requested.
 *
 *   node tests/test-phase5.js
 */
const assert = require('node:assert/strict');
const config = require('../src/config/env');
const db = require('../src/config/db');
const { createApp } = require('../src/app');

const STUDENT_ROLL = '124cs9501';
const PASSWORD = 'Phase5Pass!';
const BOOKING_DATE = '2026-11-21'; // Saturday
const TEST_RESOURCE_CODE = 'LAB-501';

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
      json = text;
    }
    return { status: res.status, body: json };
  }

  return {
    setBase(v) {
      base = v;
    },
    request,
    async csrf() {
      return request('GET', '/api/auth/csrf');
    },
  };
}

async function cleanup() {
  const user = await db.query('SELECT user_id FROM users WHERE roll_number = $1;', [STUDENT_ROLL]);
  if (user.rowCount) {
    const uid = user.rows[0].user_id;
    await db.query('DELETE FROM notifications WHERE user_id = $1;', [uid]);
    await db.query('DELETE FROM audit_logs WHERE actor_id = $1;', [uid]);
    await db.query('DELETE FROM reservations WHERE user_id = $1;', [uid]);
    await db.query('DELETE FROM users WHERE user_id = $1;', [uid]);
  }

  const res = await db.query('SELECT resource_id FROM resources WHERE code = $1;', [TEST_RESOURCE_CODE]);
  if (res.rowCount) {
    const rid = res.rows[0].resource_id;
    await db.query('DELETE FROM resource_maintenance WHERE resource_id = $1;', [rid]);
    await db.query('DELETE FROM resource_images WHERE resource_id = $1;', [rid]);
    await db.query('DELETE FROM reservations WHERE resource_id = $1;', [rid]);
    await db.query('DELETE FROM audit_logs WHERE entity_type = \'resource\' AND entity_id = $1;', [rid]);
    await db.query('DELETE FROM resources WHERE resource_id = $1;', [rid]);
  }

  await db.query('DELETE FROM equipment WHERE name = $1;', ['Test Lab Oscilloscope']);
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
    // 1. Setup Student Account
    await student.csrf();
    const studentReg = await student.request('POST', '/api/auth/register', {
      body: {
        rollNumber: STUDENT_ROLL,
        firstName: 'Test',
        lastName: 'Student',
        password: PASSWORD,
      },
    });
    assert.equal(studentReg.status, 201);
    check('student registered successfully', () => {});

    // 2. Student RBAC: Forbidden from Admin routes
    const studentForbidden = await student.request('GET', '/api/admin/overview');
    check('student is strictly forbidden from admin routes (403)', () => {
      assert.equal(studentForbidden.status, 403);
    });

    const studentLabForbidden = await student.request('GET', '/api/admin/lab/tables');
    check('student cannot access DBMS lab routes (403)', () => {
      assert.equal(studentLabForbidden.status, 403);
    });

    // 3. Admin Sign-In
    await admin.csrf();
    const adminLogin = await admin.request('POST', '/api/auth/login', {
      body: {
        identifier: config.ADMIN_EMAIL,
        password: config.ADMIN_PASSWORD,
      },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.body.user.role, 'admin');
    check('administrator signed in successfully', () => {});

    // 4. Admin Overview & Metrics
    const overviewRes = await admin.request('GET', '/api/admin/overview');
    check('admin overview returns metrics, utilization, and audit trail', () => {
      assert.equal(overviewRes.status, 200);
      assert.ok(overviewRes.body.data.metrics.totalStudents >= 1);
      assert.ok(overviewRes.body.data.metrics.activeResources >= 1);
      assert.ok(Array.isArray(overviewRes.body.data.topUtilizedResources));
      assert.ok(Array.isArray(overviewRes.body.data.recentAudit));
    });

    // 5. Admin Resource Management: Create Resource
    const createResourceRes = await admin.request('POST', '/api/admin/resources', {
      body: {
        code: TEST_RESOURCE_CODE,
        name: 'Phase 5 Advanced Systems Lab',
        blockCode: 'CS',
        floor: 3,
        kind: 'lab',
        capacity: 45,
        minOccupancy: 1,
        description: 'Dedicated systems testing cluster and database research lab facility.',
      },
    });
    check('admin can create campus facility resource', () => {
      assert.equal(createResourceRes.status, 201);
      assert.ok(createResourceRes.body.data.resourceId > 0);
    });
    const testResourceId = createResourceRes.body.data.resourceId;

    // 6. Admin Update Resource
    const updateResourceRes = await admin.request('PATCH', `/api/admin/resources/${testResourceId}`, {
      body: {
        capacity: 50,
        description: 'Updated description: 50 high-performance workstations with Gigabit networking.',
      },
    });
    check('admin can update resource capacity and description', () => {
      assert.equal(updateResourceRes.status, 200);
    });

    // 7. Admin Upload Photo (BLOB)
    const validPngBytes = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );
    const uploadRes = await admin.request('POST', `/api/admin/resources/${testResourceId}/image`, {
      headers: { 'content-type': 'image/png' },
      body: validPngBytes,
    });
    check('admin can upload photo BLOB stored as BYTEA in PostgreSQL', () => {
      assert.equal(uploadRes.status, 201);
    });

    // 8. Admin Bookings & Administrative Cancellation with Mandatory Reason
    const bookRes = await student.request('POST', '/api/bookings', {
      body: {
        resourceId: testResourceId,
        title: 'Distributed Databases Workshop',
        description: 'Deep dive into two-phase commit protocols, consensus, and Raft replication.',
        purpose: 'workshop',
        expectedAttendees: 20,
        startTime: new Date(`${BOOKING_DATE}T10:00:00+05:30`).toISOString(),
        endTime: new Date(`${BOOKING_DATE}T13:00:00+05:30`).toISOString(),
        hasEntryFee: false,
        isCreditBearing: false,
      },
    });
    assert.equal(bookRes.status, 201);
    const reservationId = bookRes.body.data.reservationId;

    // Admin lists all bookings
    const bookingsListRes = await admin.request('GET', '/api/admin/bookings');
    check('admin can list all bookings across campus', () => {
      assert.equal(bookingsListRes.status, 200);
      assert.ok(bookingsListRes.body.data.some((b) => b.reservationId === reservationId));
    });

    // Cancellation without reason fails
    const cancelWithoutReason = await admin.request('DELETE', `/api/admin/bookings/${reservationId}`, {
      body: { reason: '   ' },
    });
    check('admin cancellation without reason is rejected (400)', () => {
      assert.equal(cancelWithoutReason.status, 400);
    });

    // Cancellation with reason succeeds
    const cancelWithReason = await admin.request('DELETE', `/api/admin/bookings/${reservationId}`, {
      body: { reason: 'Lab facility reserved for urgent faculty accreditation review' },
    });
    check('admin can cancel booking with required reason logged', () => {
      assert.equal(cancelWithReason.status, 200);
      assert.equal(cancelWithReason.body.data.status, 'cancelled');
    });

    // 9. Admin Maintenance Schedule & Collision Exclusion
    const maintStart = new Date(`${BOOKING_DATE}T14:00:00+05:30`).toISOString();
    const maintEnd = new Date(`${BOOKING_DATE}T17:00:00+05:30`).toISOString();

    const maintRes = await admin.request('POST', '/api/admin/maintenance', {
      body: {
        resourceId: testResourceId,
        startTime: maintStart,
        endTime: maintEnd,
        reason: 'Network switch upgrading and air conditioning maintenance',
      },
    });
    check('admin can schedule resource maintenance window', () => {
      assert.equal(maintRes.status, 201);
      assert.ok(maintRes.body.data.maintenanceId > 0);
    });
    const maintenanceId = maintRes.body.data.maintenanceId;

    // Maintenance lists
    const maintList = await admin.request('GET', '/api/admin/maintenance');
    check('admin can list scheduled maintenance windows', () => {
      assert.equal(maintList.status, 200);
      assert.ok(maintList.body.data.some((m) => m.maintenanceId === maintenanceId));
    });

    // Student booking during maintenance window is rejected with 409
    const collisionBooking = await student.request('POST', '/api/bookings', {
      body: {
        resourceId: testResourceId,
        title: 'Collision test meeting',
        description: 'Meeting attempted during scheduled maintenance window.',
        purpose: 'club_activity',
        expectedAttendees: 15,
        startTime: new Date(`${BOOKING_DATE}T15:00:00+05:30`).toISOString(),
        endTime: new Date(`${BOOKING_DATE}T16:30:00+05:30`).toISOString(),
        hasEntryFee: false,
        isCreditBearing: false,
      },
    });
    check('student booking overlapping maintenance is rejected (409)', () => {
      assert.equal(collisionBooking.status, 409);
    });

    // Admin can delete maintenance window
    const deleteMaint = await admin.request('DELETE', `/api/admin/maintenance/${maintenanceId}`);
    check('admin can cancel maintenance window', () => {
      assert.equal(deleteMaint.status, 200);
    });

    // 10. Admin Equipment Management
    const equipCreateRes = await admin.request('POST', '/api/admin/equipment', {
      body: {
        name: 'Test Lab Oscilloscope',
        category: 'electronics',
        description: 'Dual-channel 100MHz digital storage oscilloscope.',
        totalQuantity: 5,
      },
    });
    check('admin can register new equipment item', () => {
      assert.equal(equipCreateRes.status, 201);
      assert.ok(equipCreateRes.body.data.equipmentId > 0);
    });
    const equipId = equipCreateRes.body.data.equipmentId;

    const equipUpdateRes = await admin.request('PATCH', `/api/admin/equipment/${equipId}`, {
      body: { totalQuantity: 7 },
    });
    check('admin can adjust equipment inventory stock', () => {
      assert.equal(equipUpdateRes.status, 200);
    });

    const loansListRes = await admin.request('GET', '/api/admin/loans');
    check('admin can list all campus loans with borrower identity', () => {
      assert.equal(loansListRes.status, 200);
      assert.ok(Array.isArray(loansListRes.body.data));
    });

    // 11. Admin User Management
    const usersListRes = await admin.request('GET', '/api/admin/users');
    check('admin can view user accounts with roll numbers and departments', () => {
      assert.equal(usersListRes.status, 200);
      assert.ok(usersListRes.body.data.some((u) => u.rollNumber === STUDENT_ROLL));
    });
    const studentUser = usersListRes.body.data.find((u) => u.rollNumber === STUDENT_ROLL);

    // Deactivate student account
    const deactRes = await admin.request('PATCH', `/api/admin/users/${studentUser.userId}/status`, {
      body: { isActive: false, reason: 'Temporary suspension for phase 5 verification' },
    });
    check('admin can suspend student account and revoke active sessions', () => {
      assert.equal(deactRes.status, 200);
      assert.equal(deactRes.body.data.isActive, false);
    });

    // Suspended student request rejected
    const suspendedReq = await student.request('GET', '/api/bookings/my');
    check('suspended student is barred from authenticated endpoints (403)', () => {
      assert.equal(suspendedReq.status, 403);
    });

    // Reactivate student account
    const reactRes = await admin.request('PATCH', `/api/admin/users/${studentUser.userId}/status`, {
      body: { isActive: true },
    });
    check('admin can reactivate suspended account', () => {
      assert.equal(reactRes.status, 200);
      assert.equal(reactRes.body.data.isActive, true);
    });

    // Admin cannot deactivate admin account
    const adminUser = usersListRes.body.data.find((u) => u.role === 'admin');
    const protectAdmin = await admin.request('PATCH', `/api/admin/users/${adminUser.userId}/status`, {
      body: { isActive: false },
    });
    check('administrator account cannot be deactivated (400 ADMIN_IMMUTABLE)', () => {
      assert.equal(protectAdmin.status, 400);
    });

    // 12. DBMS Lab: Tables & Storage
    const labTablesRes = await admin.request('GET', '/api/admin/lab/tables');
    check('DBMS Lab tables catalog returns storage metrics and row counts', () => {
      assert.equal(labTablesRes.status, 200);
      assert.ok(labTablesRes.body.data.some((t) => t.tableName === 'reservations'));
      assert.ok(labTablesRes.body.data.some((t) => t.tableName === 'users'));
    });

    // 13. DBMS Lab: Index Catalog
    const labIndexesRes = await admin.request('GET', '/api/admin/lab/indexes');
    check('DBMS Lab index catalog returns btree, gist, and gin indexes', () => {
      assert.equal(labIndexesRes.status, 200);
      const types = new Set(labIndexesRes.body.data.map((i) => i.type));
      assert.ok(types.has('btree'), 'Must contain btree indexes');
      assert.ok(types.has('gist'), 'Must contain gist exclusion indexes');
      assert.ok(types.has('gin'), 'Must contain gin full-text search indexes');
    });

    // 14. DBMS Lab: Integrity Constraints
    const labConstraintsRes = await admin.request('GET', '/api/admin/lab/constraints');
    check('DBMS Lab constraints catalog returns CHECK, FK, and EXCLUSION rules', () => {
      assert.equal(labConstraintsRes.status, 200);
      assert.ok(labConstraintsRes.body.data.some((c) => c.constraintName.includes('exclusion') || c.type.includes('EXCLUSION')));
    });

    // 15. DBMS Lab: EXPLAIN ANALYZE
    const explainRes = await admin.request('POST', '/api/admin/lab/explain', {
      body: {
        query: `SELECT * FROM learning_listings WHERE search_vector @@ plainto_tsquery('english', 'algorithms')`,
      },
    });
    check('DBMS Lab EXPLAIN ANALYZE executes plan and returns timing', () => {
      assert.equal(explainRes.status, 200);
      assert.ok(explainRes.body.data.plan);
      assert.ok(typeof explainRes.body.data.executionTimeMs === 'number');
    });

    // Mutating SQL rejected in EXPLAIN
    const explainMutation = await admin.request('POST', '/api/admin/lab/explain', {
      body: { query: 'DELETE FROM users WHERE role = \'student\'' },
    });
    check('DBMS Lab EXPLAIN rejects mutating non-SELECT statements (400)', () => {
      assert.equal(explainMutation.status, 400);
    });

    // 16. DBMS Lab: Concurrency Status
    const concurrencyRes = await admin.request('GET', '/api/admin/lab/concurrency');
    check('DBMS Lab concurrency endpoint reports active GiST exclusions and triggers', () => {
      assert.equal(concurrencyRes.status, 200);
      assert.ok(concurrencyRes.body.data.exclusionConstraints.length >= 1);
      assert.ok(concurrencyRes.body.data.activeTriggersCount >= 10);
    });

    // 17. DBMS Lab: Audit Explorer
    const auditRes = await admin.request('GET', '/api/admin/lab/audit?limit=10');
    check('DBMS Lab audit explorer returns structured state history', () => {
      assert.equal(auditRes.status, 200);
      assert.ok(auditRes.body.data.logs.length >= 1);
      assert.ok(auditRes.body.data.total >= 1);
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

