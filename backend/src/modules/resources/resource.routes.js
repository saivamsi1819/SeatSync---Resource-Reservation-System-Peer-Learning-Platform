const express = require('express');
const controller = require('./resource.controller');
const asyncHandler = require('../../lib/asyncHandler');

const router = express.Router();

router.get('/', asyncHandler(controller.listResources));
router.get('/:resourceId/image', asyncHandler(controller.getImage));
router.get('/:resourceId/schedule', asyncHandler(controller.getSchedule));
router.get('/:resourceId', asyncHandler(controller.getResource));

module.exports = router;
