const db = require('../config/db');
const { AppError } = require('../lib/errors');
const { ACCESS_COOKIE, verifyAccessToken } = require('../lib/tokens');

/**
 * Authenticates from the httpOnly access cookie, or a Bearer token for
 * non-browser clients. The user is re-read from the database on every request
 * so deactivation and role changes take effect immediately.
 */
async function authenticate(req, res, next) {
  try {
    const header = req.get('authorization');
    const bearer = header && header.startsWith('Bearer ') ? header.slice(7) : null;
    const token = bearer || req.cookies?.[ACCESS_COOKIE];

    if (!token) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        throw new AppError(401, 'TOKEN_EXPIRED', 'Your session has expired. Please refresh or sign in again.');
      }
      throw new AppError(401, 'INVALID_TOKEN', 'Your session is not valid. Please sign in again.');
    }

    const result = await db.query(
      `SELECT user_id, full_name, first_name, middle_name, last_name, email, role,
              roll_number, department, admission_year, program_code, is_active
         FROM users
        WHERE user_id = $1;`,
      [payload.sub]
    );

    if (result.rowCount === 0) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Account no longer exists.');
    }

    const user = result.rows[0];
    if (!user.is_active) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'This account has been deactivated.');
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in.'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.'));
    }
    next();
  };
}

module.exports = { authenticate, requireRole };
