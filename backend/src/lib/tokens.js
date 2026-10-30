const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config/env');

const ACCESS_COOKIE = 'seatsync_at';
const REFRESH_COOKIE = 'seatsync_rt';
const CSRF_COOKIE = 'seatsync_csrf';

const JWT_OPTIONS = { issuer: 'seatsync', audience: 'seatsync-web' };

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user.user_id),
      role: user.role,
      email: user.email,
      name: user.full_name ?? user.name,
    },
    config.JWT_SECRET,
    { ...JWT_OPTIONS, expiresIn: `${config.ACCESS_TOKEN_TTL_MINUTES}m` }
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, config.JWT_SECRET, JWT_OPTIONS);
}

function newRefreshToken() {
  const token = crypto.randomBytes(48).toString('base64url');
  return { token, hash: hashRefreshToken(token) };
}

function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function baseCookie() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.NODE_ENV === 'production',
    path: '/',
  };
}

function setAuthCookies(res, accessToken, refreshToken) {
  res.cookie(ACCESS_COOKIE, accessToken, {
    ...baseCookie(),
    maxAge: config.ACCESS_TOKEN_TTL_MINUTES * 60 * 1000,
  });
  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...baseCookie(),
    maxAge: config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookies(res) {
  res.clearCookie(ACCESS_COOKIE, baseCookie());
  res.clearCookie(REFRESH_COOKIE, baseCookie());
}

function setCsrfCookie(res, token) {
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: false, // the SPA must read it to echo it in a header
    sameSite: 'lax',
    secure: config.NODE_ENV === 'production',
    path: '/',
  });
}

module.exports = {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  CSRF_COOKIE,
  signAccessToken,
  verifyAccessToken,
  newRefreshToken,
  hashRefreshToken,
  setAuthCookies,
  clearAuthCookies,
  setCsrfCookie,
};
