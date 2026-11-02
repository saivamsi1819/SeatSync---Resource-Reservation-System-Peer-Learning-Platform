/**
 * Phase 1 authentication integration test.
 * Starts the real Express app against the configured database and exercises
 * registration, login, CSRF, sessions, refresh rotation, logout, and roles.
 *
 *   npm run test:auth
 */
const assert = require('node:assert/strict');

const config = require('../src/config/env');
const db = require('../src/config/db');
const { createApp } = require('../src/app');

const TEST_ROLL = '124cs9001';
const TEST_EMAIL = `${TEST_ROLL}@iiitk.ac.in`;
const TEST_PASSWORD = 'TestPassword1!';

const jar = new Map();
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

function rememberCookies(res) {
  const cookies = res.headers.getSetCookie?.() ?? [];
  for (const raw of cookies) {
    const first = raw.split(';')[0];
    const index = first.indexOf('=');
    if (index < 0) continue;
    const name = first.slice(0, index);
    const value = first.slice(index + 1);
    if (!value) jar.delete(name);
    else jar.set(name, value);
  }
}

function cookieHeader() {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
}

async function request(method, path, { body, csrf = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const cookies = cookieHeader();
  if (cookies) headers.cookie = cookies;
  if (csrf && jar.get('seatsync_csrf')) headers['x-csrf-token'] = jar.get('seatsync_csrf');

  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual',
  });
  rememberCookies(res);

  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, body: json };
}

let base = '';

async function cleanupUsers() {
  await db.query(
    `DELETE FROM audit_logs
      WHERE actor_id IN (SELECT user_id FROM users WHERE roll_number = $1)
         OR details->>'identifier' = $2;`,
    [TEST_ROLL, TEST_EMAIL]
  );
  await db.query('DELETE FROM users WHERE roll_number = $1;', [TEST_ROLL]);
}

(async () => {
  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}`;

  try {
    await cleanupUsers();

    const csrf = await request('GET', '/api/auth/csrf');
    check('CSRF endpoint returns a token', () => {
      assert.equal(csrf.status, 200);
      assert.match(csrf.body.csrfToken, /^[a-f0-9]{64}$/);
      assert.ok(jar.has('seatsync_csrf'));
    });

    const health = await request('GET', '/api/health');
    check('health endpoint reports the database', () => {
      assert.equal(health.status, 200);
      assert.equal(health.body.status, 'ok');
      assert.equal(health.body.database.database, config.DB_NAME);
    });

    const anonymous = await request('GET', '/api/auth/me');
    check('anonymous /me is rejected', () => {
      assert.equal(anonymous.status, 401);
      assert.equal(anonymous.body.error, 'UNAUTHENTICATED');
    });

    const noCsrf = await request('POST', '/api/auth/register', {
      csrf: false,
      body: {
        firstName: 'Auth',
        middleName: '',
        lastName: 'Test',
        rollNumber: TEST_ROLL,
        password: TEST_PASSWORD,
      },
    });
    check('registration without CSRF is rejected', () => {
      assert.equal(noCsrf.status, 403);
      assert.equal(noCsrf.body.error, 'CSRF_FAILED');
    });

    const badRoll = await request('POST', '/api/auth/register', {
      body: {
        firstName: 'Auth',
        middleName: '',
        lastName: 'Test',
        rollNumber: '124xx0001',
        password: TEST_PASSWORD,
      },
    });
    check('invalid roll number is rejected', () => {
      assert.equal(badRoll.status, 400);
      assert.equal(badRoll.body.error, 'VALIDATION_ERROR');
    });

    const registered = await request('POST', '/api/auth/register', {
      body: {
        firstName: 'Auth',
        middleName: '',
        lastName: 'Test',
        rollNumber: TEST_ROLL,
        password: TEST_PASSWORD,
      },
    });
    check('student registration succeeds', () => {
      assert.equal(registered.status, 201);
      assert.equal(registered.body.user.email, TEST_EMAIL);
      assert.equal(registered.body.user.firstName, 'Auth');
      assert.equal(registered.body.user.lastName, 'Test');
      assert.equal(registered.body.user.role, 'student');
      assert.equal(registered.body.user.rollNumber, TEST_ROLL);
      assert.equal(registered.body.user.department, 'cs');
      assert.ok(jar.has('seatsync_at'));
      assert.ok(jar.has('seatsync_rt'));
    });

    const duplicate = await request('POST', '/api/auth/register', {
      body: {
        firstName: 'Auth',
        middleName: '',
        lastName: 'Test',
        rollNumber: TEST_ROLL,
        password: TEST_PASSWORD,
      },
    });
    check('duplicate registration is rejected', () => {
      assert.equal(duplicate.status, 409);
      assert.equal(duplicate.body.error, 'ACCOUNT_EXISTS');
    });

    const me = await request('GET', '/api/auth/me');
    check('authenticated /me returns the student', () => {
      assert.equal(me.status, 200);
      assert.equal(me.body.user.email, TEST_EMAIL);
      assert.equal(me.body.user.passwordHash, undefined);
    });

    const logout = await request('POST', '/api/auth/logout');
    check('logout clears the session', () => {
      assert.equal(logout.status, 200);
      assert.equal(jar.has('seatsync_at'), false);
      assert.equal(jar.has('seatsync_rt'), false);
    });

    const afterLogout = await request('GET', '/api/auth/me');
    check('/me after logout is rejected', () => {
      assert.equal(afterLogout.status, 401);
    });

    const wrongPassword = await request('POST', '/api/auth/login', {
      body: { identifier: TEST_ROLL, password: 'WrongPassword1!' },
    });
    check('wrong password is rejected', () => {
      assert.equal(wrongPassword.status, 401);
      assert.equal(wrongPassword.body.error, 'INVALID_CREDENTIALS');
    });

    const login = await request('POST', '/api/auth/login', {
      body: { identifier: TEST_ROLL, password: TEST_PASSWORD },
    });
    check('login by roll number succeeds', () => {
      assert.equal(login.status, 200);
      assert.equal(login.body.user.email, TEST_EMAIL);
      assert.ok(jar.has('seatsync_at'));
    });

    const oldRefresh = jar.get('seatsync_rt');
    const refreshed = await request('POST', '/api/auth/refresh');
    check('refresh rotates the session', () => {
      assert.equal(refreshed.status, 200);
      assert.notEqual(jar.get('seatsync_rt'), oldRefresh);
    });

    const meAfterRefresh = await request('GET', '/api/auth/me');
    check('new access token works after refresh', () => {
      assert.equal(meAfterRefresh.status, 200);
    });

    // Replay the rotated-out refresh token: must fail and revoke the family.
    jar.set('seatsync_rt', oldRefresh);
    const reused = await request('POST', '/api/auth/refresh');
    check('reused refresh token is rejected', () => {
      assert.equal(reused.status, 401);
      assert.equal(reused.body.error, 'REFRESH_REUSED');
    });

    const loginAdmin =
      config.ADMIN_EMAIL && config.ADMIN_PASSWORD
        ? await request('POST', '/api/auth/login', {
            body: { identifier: config.ADMIN_EMAIL, password: config.ADMIN_PASSWORD },
          })
        : null;

    check('admin login returns the admin role', () => {
      if (!loginAdmin) {
        console.log('      (skipped: ADMIN_EMAIL/ADMIN_PASSWORD not configured)');
        return;
      }
      assert.equal(loginAdmin.status, 200);
      assert.equal(loginAdmin.body.user.role, 'admin');
    });

    if (loginAdmin?.status === 200) {
      await request('POST', '/api/auth/logout');
    }
  } finally {
    await cleanupUsers();
    await new Promise((resolve) => server.close(resolve));
    await db.close();
    console.log(`\n${passed} passed, ${failed} failed.`);
    process.exit(failed === 0 ? 0 : 1);
  }
})().catch(async (err) => {
  console.error('Auth test crashed:', err);
  try {
    await cleanupUsers();
  } catch {}
  try {
    await db.close();
  } catch {}
  process.exit(1);
});
