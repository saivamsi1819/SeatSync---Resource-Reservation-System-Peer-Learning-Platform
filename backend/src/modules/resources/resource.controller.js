const resourceService = require('./resource.service');
const { AppError } = require('../../lib/errors');

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_ID', 'A valid numeric id is required.');
  }
  return id;
}

function todayInIst() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

async function listResources(req, res) {
  const { kind, block, minCapacity, search } = req.query;
  const data = await resourceService.listResources({
    kind,
    blockCode: block,
    minCapacity: minCapacity ? Number(minCapacity) : undefined,
    search,
  });

  res.json({ success: true, count: data.length, data });
}

async function getResource(req, res) {
  const data = await resourceService.getResource(parseId(req.params.resourceId));
  res.json({ success: true, data });
}

async function getSchedule(req, res) {
  const data = await resourceService.getSchedule(
    parseId(req.params.resourceId),
    req.query.date || todayInIst()
  );
  res.json({ success: true, data });
}

async function getImage(req, res) {
  const image = await resourceService.getPrimaryImage(parseId(req.params.resourceId));
  res.set('Content-Type', image.mime_type);
  res.set('Cache-Control', 'public, max-age=86400');
  res.send(image.image_data);
}

async function listAdminResources(req, res) {
  const data = await resourceService.listResources({
    kind: req.query.kind,
    blockCode: req.query.block,
    minCapacity: req.query.minCapacity ? Number(req.query.minCapacity) : undefined,
    search: req.query.search,
    includeInactive: true,
  });
  res.json({ success: true, count: data.length, data });
}

async function createResource(req, res) {
  const data = await resourceService.createResource(req.body, req.user.user_id);
  res.status(201).json({ success: true, message: 'Resource created.', data });
}

async function updateResource(req, res) {
  const data = await resourceService.updateResource(
    parseId(req.params.resourceId),
    req.body,
    req.user.user_id
  );
  res.json({ success: true, message: 'Resource updated.', data });
}

async function uploadImage(req, res) {
  if (!Buffer.isBuffer(req.body)) {
    throw new AppError(415, 'IMAGE_REQUIRED', 'Send image bytes with an image content type.');
  }

  const data = await resourceService.saveImage(
    parseId(req.params.resourceId),
    req.body,
    req.get('content-type'),
    req.user.user_id
  );
  res.status(201).json({ success: true, message: 'Image uploaded.', data });
}

async function deleteResource(req, res) {
  const result = await resourceService.deleteResource(
    parseId(req.params.resourceId),
    req.user.user_id
  );
  res.json({ success: true, message: 'Resource removed successfully.', data: result });
}

async function listMaintenance(req, res) {
  const data = await resourceService.listMaintenance();
  res.json({ success: true, count: data.length, data });
}

async function createMaintenance(req, res) {
  const data = await resourceService.createMaintenance(req.body, req.user.user_id);
  res.status(201).json({
    success: true,
    message:
      data.cancelledBookings > 0
        ? `Maintenance scheduled. ${data.cancelledBookings} overlapping booking(s) were automatically cancelled.`
        : 'Maintenance scheduled.',
    data,
  });
}

module.exports = {
  listResources,
  getResource,
  getSchedule,
  getImage,
  listAdminResources,
  createResource,
  updateResource,
  deleteResource,
  uploadImage,
  listMaintenance,
  createMaintenance,
};
