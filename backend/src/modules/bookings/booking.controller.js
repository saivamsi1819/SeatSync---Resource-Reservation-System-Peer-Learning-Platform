const bookingService = require('./booking.service');
const resourceService = require('../resources/resource.service');
const { AppError } = require('../../lib/errors');

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_ID', 'A valid numeric id is required.');
  }
  return id;
}

async function availability(req, res) {
  const resourceId = parseId(req.query.resourceId);
  const date =
    req.query.date ||
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

  const data = await resourceService.getSchedule(resourceId, date);
  res.json({ success: true, data });
}

async function create(req, res) {
  const data = await bookingService.createBooking(req.user.user_id, req.body);
  res.status(201).json({
    success: true,
    message: 'Booking confirmed.',
    data,
  });
}

async function mine(req, res) {
  const data = await bookingService.listMyBookings(req.user.user_id);
  res.json({ success: true, count: data.length, data });
}

async function cancel(req, res) {
  await bookingService.cancelBooking(parseId(req.params.reservationId), req.user.user_id, {
    reason: req.body.reason,
    isAdmin: req.user.role === 'admin',
  });
  res.json({ success: true, message: 'Booking cancelled.' });
}

async function all(req, res) {
  const data = await bookingService.listAllBookings({
    status: req.query.status,
    resourceId: req.query.resourceId ? Number(req.query.resourceId) : undefined,
    from: req.query.from,
    to: req.query.to,
  });
  res.json({ success: true, count: data.length, data });
}

async function adminCancel(req, res) {
  await bookingService.cancelBooking(parseId(req.params.reservationId), req.user.user_id, {
    reason: req.body.reason,
    isAdmin: true,
  });
  res.json({ success: true, data: { status: 'cancelled' }, message: 'Booking cancelled by administrator.' });
}

async function pay(req, res, next) {
  try {
    const reservationId = parseId(req.params.reservationId);
    const userId = req.user.user_id || req.user.userId;
    const idempotencyKey = req.get('x-idempotency-key') || req.body.idempotencyKey;
    const data = await bookingService.payReservation(userId, reservationId, req.body.pin, idempotencyKey);
    res.json({
      success: true,
      message: 'Booking payment successful.',
      data,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { availability, create, mine, cancel, all, adminCancel, pay };
