const express = require('express');
const config = require('../../config/env');
const resourceController = require('../resources/resource.controller');
const bookingController = require('../bookings/booking.controller');
const adminController = require('./admin.controller');
const { cancelBookingSchema } = require('../bookings/booking.schemas');
const {
  createResourceSchema,
  updateResourceSchema,
  maintenanceSchema,
} = require('../resources/resource.schemas');
const {
  createEquipmentSchema,
  updateEquipmentSchema,
  toggleUserStatusSchema,
  explainQuerySchema,
} = require('./admin.schemas');
const { authenticate, requireRole } = require('../../middleware/auth');
const { validateBody } = require('../../middleware/validate');
const asyncHandler = require('../../lib/asyncHandler');

const router = express.Router();

router.use(authenticate, requireRole('admin'));

// Overview / metrics
router.get('/overview', asyncHandler(adminController.overview));

// Resource management
router.get('/resources', asyncHandler(resourceController.listAdminResources));
router.post(
  '/resources',
  validateBody(createResourceSchema),
  asyncHandler(resourceController.createResource)
);
router.patch(
  '/resources/:resourceId',
  validateBody(updateResourceSchema),
  asyncHandler(resourceController.updateResource)
);
router.delete('/resources/:resourceId', asyncHandler(resourceController.deleteResource));
router.post(
  '/resources/:resourceId/image',
  express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp'],
    limit: config.MAX_IMAGE_BYTES,
  }),
  asyncHandler(resourceController.uploadImage)
);

// Maintenance
router.get('/maintenance', asyncHandler(resourceController.listMaintenance));
router.post(
  '/maintenance',
  validateBody(maintenanceSchema),
  asyncHandler(resourceController.createMaintenance)
);
router.delete('/maintenance/:maintenanceId', asyncHandler(adminController.deleteMaintenance));

// Bookings
router.get('/bookings', asyncHandler(bookingController.all));
router.delete(
  '/bookings/:reservationId',
  validateBody(cancelBookingSchema),
  asyncHandler(bookingController.adminCancel)
);

// Users management
router.get('/users', asyncHandler(adminController.users));
router.patch(
  '/users/:userId/status',
  validateBody(toggleUserStatusSchema),
  asyncHandler(adminController.toggleUser)
);

// Equipment inventory & loans
router.get('/equipment', asyncHandler(adminController.equipment));
router.post(
  '/equipment',
  validateBody(createEquipmentSchema),
  asyncHandler(adminController.createEquipment)
);
router.patch(
  '/equipment/:equipmentId',
  validateBody(updateEquipmentSchema),
  asyncHandler(adminController.updateEquipment)
);
router.delete('/equipment/:equipmentId', asyncHandler(adminController.deleteEquipment));
router.get('/loans', asyncHandler(adminController.loans));

// DBMS Lab Diagnostics
router.get('/lab/tables', asyncHandler(adminController.labTables));
router.get('/lab/indexes', asyncHandler(adminController.labIndexes));
router.get('/lab/constraints', asyncHandler(adminController.labConstraints));
router.get('/lab/audit', asyncHandler(adminController.labAudit));
router.post(
  '/lab/explain',
  validateBody(explainQuerySchema),
  asyncHandler(adminController.labExplain)
);
router.get('/lab/concurrency', asyncHandler(adminController.labConcurrency));

module.exports = router;
