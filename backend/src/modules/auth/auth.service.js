const bcrypt = require('bcryptjs');

const db = require('../../config/db');
const config = require('../../config/env');
const { AppError } = require('../../lib/errors');
const {
  signAccessToken,
  newRefreshToken,
  hashRefreshToken,
} = require('../../lib/tokens');
const { logAudit } = require('../../services/auditService');

const PUBLIC_USER_COLUMNS = `
  user_id, full_name, first_name, middle_name, last_name, email, role, roll_number,
  department, admission_year, program_code, is_active, created_at
`;

// A real bcrypt hash used to equalize timing when the account does not exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', config.BCRYPT_ROUNDS);

function toPublicUser(row) {
  return {
    userId: Number(row.user_id),
    fullName: row.full_name,
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    email: row.email,
    role: row.role,
    rollNumber: row.roll_number,
    department: row.department,
    admissionYear: row.admission_year,
    programCode: row.program_code,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

async function safeAudit(executor, params) {
  try {
    await logAudit(executor, params);
  } catch (err) {
    console.error('[auth] audit write failed:', err.message);
  }
}

async function createSession(client, userId, req) {
  const { token, hash } = newRefreshToken();
  const expiresAt = new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

  await client.query(
    `INSERT INTO user_sessions (user_id, refresh_token_hash, user_agent, ip_address, expires_at)
     VALUES ($1, $2, $3, $4, $5);`,
    [
      userId,
      hash,
      (req.get('user-agent') || '').slice(0, 300) || null,
      req.ip || null,
      expiresAt,
    ]
  );

  return token;
}

async function register({ firstName, middleName, lastName, rollNumber, password }, req) {
  const email = `${rollNumber}@iiitk.ac.in`;
  const fullName = [firstName, middleName, lastName].filter(Boolean).join(' ');
  const passwordHash = await bcrypt.hash(password, config.BCRYPT_ROUNDS);

  try {
    const result = await db.withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT 1 FROM users WHERE roll_number = $1 OR email = $2;`,
        [rollNumber, email]
      );
      if (existing.rowCount > 0) {
        throw new AppError(409, 'ACCOUNT_EXISTS', 'An account with this roll number already exists.');
      }

      const inserted = await client.query(
        `INSERT INTO users
           (full_name, first_name, middle_name, last_name, email, password_hash, role, roll_number)
         VALUES ($1, $2, $3, $4, $5, $6, 'student', $7)
         RETURNING ${PUBLIC_USER_COLUMNS};`,
        [fullName, firstName, middleName || null, lastName, email, passwordHash, rollNumber]
      );
      const user = inserted.rows[0];

      await logAudit(client, {
        actorId: user.user_id,
        entityType: 'user',
        entityId: user.user_id,
        action: 'REGISTERED',
        details: { rollNumber, department: user.department },
      });

      const refreshToken = await createSession(client, user.user_id, req);
      return { user, refreshToken };
    });

    return {
      user: toPublicUser(result.user),
      accessToken: signAccessToken(result.user),
      refreshToken: result.refreshToken,
    };
  } catch (err) {
    if (err.code === '23505' || err.code === '23514') {
      throw new AppError(409, 'ACCOUNT_EXISTS', 'An account with this roll number already exists.');
    }
    throw err;
  }
}

async function login({ identifier, password }, req) {
  const key = identifier.trim().toLowerCase();
  const byEmail = key.includes('@');

  const result = await db.query(
    `SELECT ${PUBLIC_USER_COLUMNS}, password_hash
       FROM users
      WHERE ${byEmail ? 'email' : 'roll_number'} = $1;`,
    [key]
  );
  const user = result.rows[0];

  if (!user) {
    // Equalize timing with the existing-account path.
    await bcrypt.compare(password, DUMMY_HASH);
    await safeAudit(db, {
      actorId: null,
      entityType: 'auth',
      entityId: null,
      action: 'LOGIN_FAILED',
      details: { identifier: key, reason: 'unknown_account' },
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email/roll number or password.');
  }

  if (!user.is_active) {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'This account has been deactivated.');
  }

  const matches = await bcrypt.compare(password, user.password_hash);
  if (!matches) {
    await safeAudit(db, {
      actorId: user.user_id,
      entityType: 'auth',
      entityId: user.user_id,
      action: 'LOGIN_FAILED',
      details: { reason: 'wrong_password' },
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email/roll number or password.');
  }

  const refreshToken = await db.withTransaction(async (client) => {
    await client.query('UPDATE users SET last_login_at = NOW() WHERE user_id = $1;', [user.user_id]);
    await logAudit(client, {
      actorId: user.user_id,
      entityType: 'auth',
      entityId: user.user_id,
      action: 'LOGIN_SUCCEEDED',
      details: { role: user.role },
    });
    return createSession(client, user.user_id, req);
  });

  return {
    user: toPublicUser(user),
    accessToken: signAccessToken(user),
    refreshToken,
  };
}

async function refresh(rawRefreshToken, req) {
  if (!rawRefreshToken) {
    throw new AppError(401, 'REFRESH_MISSING', 'No session to refresh. Please sign in.');
  }

  const tokenHash = hashRefreshToken(rawRefreshToken);
  const existing = await db.query(
    `SELECT session_id, user_id, revoked_at, expires_at
       FROM user_sessions
      WHERE refresh_token_hash = $1;`,
    [tokenHash]
  );

  if (existing.rowCount === 0) {
    throw new AppError(401, 'INVALID_REFRESH', 'Session is no longer valid. Please sign in.');
  }

  const session = existing.rows[0];

  // Reuse of an already-revoked token is treated as theft: revoke everything.
  if (session.revoked_at) {
    await db.query(
      `UPDATE user_sessions SET revoked_at = NOW()
        WHERE user_id = $1 AND revoked_at IS NULL;`,
      [session.user_id]
    );
    throw new AppError(401, 'REFRESH_REUSED', 'Session security check failed. Please sign in again.');
  }

  if (new Date(session.expires_at) <= new Date()) {
    throw new AppError(401, 'REFRESH_EXPIRED', 'Session has expired. Please sign in again.');
  }

  const result = await db.withTransaction(async (client) => {
    const locked = await client.query(
      `SELECT s.session_id, s.revoked_at, s.expires_at,
              u.user_id, u.full_name, u.first_name, u.middle_name, u.last_name, u.email,
              u.role, u.roll_number, u.department, u.admission_year, u.program_code,
              u.is_active, u.created_at
         FROM user_sessions s
         JOIN users u ON u.user_id = s.user_id
        WHERE s.session_id = $1
        FOR UPDATE OF s;`,
      [session.session_id]
    );

    const row = locked.rows[0];
    if (!row || row.revoked_at || new Date(row.expires_at) <= new Date()) {
      throw new AppError(401, 'INVALID_REFRESH', 'Session is no longer valid.');
    }

    await client.query('UPDATE user_sessions SET revoked_at = NOW() WHERE session_id = $1;', [
      session.session_id,
    ]);

    const refreshToken = await createSession(client, row.user_id, req);

    await logAudit(client, {
      actorId: row.user_id,
      entityType: 'auth',
      entityId: row.user_id,
      action: 'SESSION_REFRESHED',
      details: {},
    });

    return { user: row, refreshToken };
  });

  return {
    user: toPublicUser(result.user),
    accessToken: signAccessToken(result.user),
    refreshToken: result.refreshToken,
  };
}

async function logout(rawRefreshToken, req) {
  if (!rawRefreshToken) return;
  const tokenHash = hashRefreshToken(rawRefreshToken);
  await db.query(
    `UPDATE user_sessions
        SET revoked_at = NOW()
      WHERE refresh_token_hash = $1 AND revoked_at IS NULL;`,
    [tokenHash]
  );
}

async function findUserById(userId) {
  const result = await db.query(
    `SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE user_id = $1;`,
    [userId]
  );
  return result.rows[0] ? toPublicUser(result.rows[0]) : null;
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  findUserById,
  toPublicUser,
};
