const express = require('express');
const config = require('../../config/env');
const controller = require('../resources/resource.controller');
const bookingController = require('../bookings/booking.controller');
const { cancelBookingSchema } = require('../bookings/booking.schemas');
const {
  createResourceSchema,
  updateResourceSchema,
  maintenanceSchema,
} = require('../resources/resource.schemas');
const { authenticate, requireRole } = require('../../middleware/auth');
const { validateBody } = require('../../middleware/validate');
const asyncHandler = require('../../lib/asyncHandler');

const router = express.Router();

router.use(authenticate, requireRole('admin'));

router.get('/resources', asyncHandler(controller.listAdminResources));
router.post(
  '/resources',
  validateBody(createResourceSchema),
  asyncHandler(controller.createResource)
);
router.patch(
  '/resources/:resourceId',
  validateBody(updateResourceSchema),
  asyncHandler(controller.updateResource)
);
router.post(
  '/resources/:resourceId/image',
  express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp'],
    limit: config.MAX_IMAGE_BYTES,
  }),
  asyncHandler(controller.uploadImage)
);

router.get('/maintenance', asyncHandler(controller.listMaintenance));
router.post(
  '/maintenance',
  validateBody(maintenanceSchema),
  asyncHandler(controller.createMaintenance)
);

router.get('/bookings', asyncHandler(bookingController.all));
router.delete(
  '/bookings/:reservationId',
  validateBody(cancelBookingSchema),
  asyncHandler(bookingController.adminCancel)
);

module.exports = router;
