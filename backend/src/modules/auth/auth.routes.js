const express = require('express');

const controller = require('./auth.controller');
const { registerSchema, loginSchema } = require('./auth.schemas');
const { validateBody } = require('../../middleware/validate');
const { authenticate } = require('../../middleware/auth');
const asyncHandler = require('../../lib/asyncHandler');

const router = express.Router();

router.get('/csrf', controller.getCsrf);
router.post('/register', validateBody(registerSchema), asyncHandler(controller.register));
router.post('/login', validateBody(loginSchema), asyncHandler(controller.login));
router.post('/refresh', asyncHandler(controller.refresh));
router.post('/logout', asyncHandler(controller.logout));
router.get('/me', authenticate, asyncHandler(controller.me));

module.exports = router;
