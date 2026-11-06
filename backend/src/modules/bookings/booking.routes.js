const express = require('express');
const controller = require('./booking.controller');
const { createBookingSchema, cancelBookingSchema } = require('./booking.schemas');
const { paySchema } = require('../wallet/wallet.schemas');
const { authenticate } = require('../../middleware/auth');
const { validateBody } = require('../../middleware/validate');
const asyncHandler = require('../../lib/asyncHandler');

const router = express.Router();

router.get('/availability', asyncHandler(controller.availability));

router.use(authenticate);

router.post('/', validateBody(createBookingSchema), asyncHandler(controller.create));
router.get('/my', asyncHandler(controller.mine));
router.post(
  '/:reservationId/pay',
  validateBody(paySchema),
  asyncHandler(controller.pay)
);
router.delete(
  '/:reservationId',
  validateBody(cancelBookingSchema),
  asyncHandler(controller.cancel)
);

module.exports = router;
