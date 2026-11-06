const { Router } = require('express');
const { authenticate } = require('../../middleware/auth');
const { validateBody } = require('../../middleware/validate');
const asyncHandler = require('../../lib/asyncHandler');
const { setPinSchema, topUpSchema } = require('./wallet.schemas');
const controller = require('./wallet.controller');

const router = Router();

router.use(authenticate);

router.get('/me', asyncHandler(controller.getMe));
router.get('/transactions', asyncHandler(controller.getTransactions));
router.post('/set-pin', validateBody(setPinSchema), asyncHandler(controller.setPin));
router.post('/top-up', validateBody(topUpSchema), asyncHandler(controller.topUp));

module.exports = router;
