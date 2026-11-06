const service = require('./event.service');
const { AppError } = require('../../lib/errors');

const id = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) {
    throw new AppError(400, 'INVALID_ID', 'A valid numeric id is required.');
  }
  return n;
};

exports.list = async (req, res) => res.json({ success: true, data: await service.listEvents() });

exports.get = async (req, res) => res.json({ success: true, data: await service.getEvent(id(req.params.eventId)) });

exports.register = async (req, res) => {
  const userId = req.user.user_id || req.user.userId;
  res.status(201).json({ success: true, data: await service.register(userId, id(req.params.eventId)) });
};

exports.pay = async (req, res) => {
  const userId = req.user.user_id || req.user.userId;
  const eventId = id(req.params.eventId);
  const registrationId = id(req.body.registrationId);
  const idempotencyKey = req.get('x-idempotency-key') || req.body.idempotencyKey;
  const data = await service.payRegistration(userId, eventId, registrationId, req.body.pin, idempotencyKey);
  res.json({ success: true, message: 'Event registration payment successful.', data });
};

exports.mine = async (req, res) => {
  const userId = req.user.user_id || req.user.userId;
  res.json({ success: true, data: await service.organizerEvents(userId) });
};

exports.registrations = async (req, res) => {
  const userId = req.user.user_id || req.user.userId;
  res.json({ success: true, data: await service.myRegistrations(userId) });
};

exports.unregister = async (req, res) => {
  const userId = req.user.user_id || req.user.userId;
  await service.unregister(userId, id(req.params.registrationId));
  res.json({ success: true, message: 'Event registration cancelled.' });
};
