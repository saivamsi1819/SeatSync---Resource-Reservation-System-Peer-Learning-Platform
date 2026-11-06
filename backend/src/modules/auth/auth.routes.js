const express = require('express');

const controller = require('./auth.controller');
const { registerSchema, loginSchema } = require('./auth.schemas');
const { validateBody } = require('../../middleware/validate');
const { authenticate } = require('../../middleware/auth');
const { rateLimit } = require('../../middleware/rateLimit');
const asyncHandler = require('../../lib/asyncHandler');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  message: 'Too many authentication attempts from this IP. Please wait a minute before retrying.',
  errorCode: 'AUTH_RATE_LIMIT_EXCEEDED',
});

router.get('/csrf', controller.getCsrf);
router.post('/register', authLimiter, validateBody(registerSchema), asyncHandler(controller.register));
router.post('/login', authLimiter, validateBody(loginSchema), asyncHandler(controller.login));
router.post('/refresh', asyncHandler(controller.refresh));
router.post('/logout', asyncHandler(controller.logout));
router.get('/me', authenticate, asyncHandler(controller.me));

module.exports = router;
