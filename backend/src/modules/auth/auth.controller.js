const authService = require('./auth.service');
const { setAuthCookies, clearAuthCookies, REFRESH_COOKIE } = require('../../lib/tokens');

function getCsrf(req, res) {
  res.json({ success: true, csrfToken: req.csrfToken });
}

async function register(req, res) {
  const { user, accessToken, refreshToken } = await authService.register(req.body, req);
  setAuthCookies(res, accessToken, refreshToken);
  res.status(201).json({
    success: true,
    message: 'Account created.',
    user,
  });
}

async function login(req, res) {
  const { user, accessToken, refreshToken } = await authService.login(req.body, req);
  setAuthCookies(res, accessToken, refreshToken);
  res.json({
    success: true,
    message: `Signed in as ${user.fullName}.`,
    user,
  });
}

async function refresh(req, res, next) {
  try {
    const raw = req.cookies?.[REFRESH_COOKIE];
    const { user, accessToken, refreshToken } = await authService.refresh(raw, req);
    setAuthCookies(res, accessToken, refreshToken);
    res.json({ success: true, user });
  } catch (err) {
    clearAuthCookies(res);
    next(err);
  }
}

async function logout(req, res) {
  await authService.logout(req.cookies?.[REFRESH_COOKIE], req);
  clearAuthCookies(res);
  res.json({ success: true, message: 'Signed out.' });
}

async function me(req, res) {
  res.json({
    success: true,
    user: authService.toPublicUser(req.user),
  });
}

module.exports = { getCsrf, register, login, refresh, logout, me };
