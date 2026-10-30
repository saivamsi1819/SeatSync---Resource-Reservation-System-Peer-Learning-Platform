const crypto = require('crypto');
const config = require('../config/env');
const { AppError } = require('../lib/errors');
const { CSRF_COOKIE, setCsrfCookie } = require('../lib/tokens');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

/**
 * Double-submit CSRF protection.
 * The cookie is readable by the SPA; every unsafe request must echo it in
 * the X-CSRF-Token header. The comparison is constant-time.
 */
function attachCsrfToken(req, res, next) {
  let token = req.cookies?.[CSRF_COOKIE];
  if (!token || !TOKEN_PATTERN.test(token)) {
    token = crypto.randomBytes(32).toString('hex');
    setCsrfCookie(res, token);
  }
  req.csrfToken = token;
  next();
}

function requireCsrf(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get('x-csrf-token');

  if (!cookieToken || !headerToken) {
    return next(new AppError(403, 'CSRF_FAILED', 'Missing CSRF token. Refresh the page and retry.'));
  }

  const a = Buffer.from(cookieToken);
  const b = Buffer.from(headerToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return next(new AppError(403, 'CSRF_FAILED', 'Invalid CSRF token. Refresh the page and retry.'));
  }

  next();
}

module.exports = { attachCsrfToken, requireCsrf };
