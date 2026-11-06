const bcrypt = require('bcryptjs');
const db = require('../../config/db');
const { AppError } = require('../../lib/errors');
const { logAudit } = require('../../services/auditService');

const BOOKING_SELECT = `
  SELECT r.reservation_id, r.user_id, r.resource_id, r.title, r.description, r.purpose,
         r.expected_attendees, r.start_time, r.end_time, r.status,
         r.has_entry_fee, r.entry_fee_amount, r.entry_fee_details, r.is_credit_bearing,
         r.participation_mode, r.max_team_size, r.fee_basis,
         r.cancellation_reason, r.hold_expires_at, r.created_at, r.updated_at,
         res.code AS resource_code, res.name AS resource_name, res.kind AS resource_kind,
         res.capacity AS resource_capacity, res.block_code, b.name AS block_name,
         u.full_name AS user_name, u.roll_number AS user_roll_number
    FROM reservations r
    JOIN resources res ON res.resource_id = r.resource_id
    LEFT JOIN blocks b ON b.block_code = res.block_code
    JOIN users u ON u.user_id = r.user_id
`;

function toBooking(row, { includeOwner = false } = {}) {
  const booking = {
    reservationId: Number(row.reservation_id),
    title: row.title,
    description: row.description,
    purpose: row.purpose,
    expectedAttendees: row.expected_attendees,
    startTime: row.start_time,
    endTime: row.end_time,
    status: row.status,
    hasEntryFee: row.has_entry_fee,
    entryFeeAmount: row.entry_fee_amount === null ? null : Number(row.entry_fee_amount),
    entryFeeDetails: row.entry_fee_details,
    isCreditBearing: row.is_credit_bearing,
    participationMode: row.participation_mode,
    maxTeamSize: row.max_team_size,
    feeBasis: row.fee_basis,
    cancellationReason: row.cancellation_reason,
    holdExpiresAt: row.hold_expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    resource: {
      resourceId: Number(row.resource_id),
      code: row.resource_code,
      name: row.resource_name,
      kind: row.resource_kind,
      capacity: row.resource_capacity,
      blockCode: row.block_code,
      blockName: row.block_name,
    },
  };

  if (includeOwner) {
    booking.owner = {
      userId: Number(row.user_id),
      fullName: row.user_name,
      rollNumber: row.user_roll_number,
    };
  }

  return booking;
}

function istWeekday(date) {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

function isWeekend(date) {
  const day = istWeekday(date);
  return day === 'Sat' || day === 'Sun';
}

function validateWindow(start, end) {
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new AppError(400, 'INVALID_TIME', 'Enter a valid start and end time.');
  }
  if (end <= start) {
    throw new AppError(400, 'INVALID_WINDOW', 'End time must be after start time.');
  }
  if (start <= new Date()) {
    throw new AppError(400, 'PAST_BOOKING', 'Bookings must be in the future.');
  }

  const durationMinutes = (end.getTime() - start.getTime()) / 60000;
  if (durationMinutes < 30 || durationMinutes > 240) {
    throw new AppError(400, 'INVALID_DURATION', 'Bookings must last between 30 minutes and 4 hours.');
  }

  if (!isWeekend(start) || !isWeekend(new Date(end.getTime() - 1000))) {
    throw new AppError(400, 'WEEKEND_ONLY', 'Rooms can only be booked on Saturdays and Sundays (IST).');
  }
}

async function notify(client, userId, type, title, body) {
  await client.query(
    `INSERT INTO notifications (user_id, type, title, body)
     VALUES ($1, $2, $3, $4);`,
    [userId, type, title, body]
  );
}

async function getBookingById(reservationId, { includeOwner = false } = {}) {
  const result = await db.query(
    `${BOOKING_SELECT} WHERE r.reservation_id = $1;`,
    [reservationId]
  );
  if (result.rowCount === 0) {
    throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
  }
  return toBooking(result.rows[0], { includeOwner });
}

async function cleanupExpiredHolds() {
  try {
    const result = await db.query(
      `UPDATE reservations
          SET status = 'cancelled', cancellation_reason = 'Payment hold expired'
        WHERE status = 'payment_hold'
          AND hold_expires_at <= NOW()
        RETURNING reservation_id;`
    );
    if (result.rowCount > 0) {
      console.log(`[holds] released ${result.rowCount} expired reservation hold(s)`);
    }
    return result.rowCount;
  } catch (err) {
    console.error('[holds] cleanup error:', err.message);
    return 0;
  }
}

async function createBooking(userId, input) {
  const start = new Date(input.startTime);
  const end = new Date(input.endTime);
  validateWindow(start, end);

  const bookingId = await db.withTransaction(async (client) => {
    // Release any expired holds on this specific resource first
    await client.query(
      `UPDATE reservations
          SET status = 'cancelled', cancellation_reason = 'Payment hold expired'
        WHERE resource_id = $1
          AND status = 'payment_hold'
          AND hold_expires_at <= NOW();`,
      [input.resourceId]
    );

    const resourceResult = await client.query(
      `SELECT resource_id, name, kind, capacity, min_occupancy, is_active
         FROM resources
        WHERE resource_id = $1
        FOR UPDATE;`,
      [input.resourceId]
    );

    if (resourceResult.rowCount === 0) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found.');
    }
    const resource = resourceResult.rows[0];
    if (!resource.is_active) {
      throw new AppError(400, 'RESOURCE_INACTIVE', 'This resource is not available for booking.');
    }
    if (input.expectedAttendees > resource.capacity) {
      throw new AppError(
        400,
        'CAPACITY_EXCEEDED',
        `Expected attendance cannot exceed the room capacity of ${resource.capacity}.`
      );
    }
    if (
      resource.kind === 'seminar_hall' &&
      input.expectedAttendees < resource.min_occupancy
    ) {
      throw new AppError(
        400,
        'MIN_OCCUPANCY',
        `${resource.name} requires at least ${resource.min_occupancy} expected attendees.`
      );
    }

    const hasFee = Boolean(input.hasEntryFee && Number(input.entryFeeAmount) > 0);
    const initialStatus = hasFee ? 'payment_hold' : 'confirmed';
    const holdExpiresAt = hasFee ? new Date(Date.now() + 10 * 60 * 1000) : null;
    const amount = input.hasEntryFee ? input.entryFeeAmount : null;

    const inserted = await client.query(
      `INSERT INTO reservations
         (user_id, resource_id, title, description, purpose, expected_attendees,
          start_time, end_time, has_entry_fee, entry_fee_amount, entry_fee_details,
          is_credit_bearing, participation_mode, max_team_size, fee_basis, is_public_event,
          status, hold_expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
       RETURNING reservation_id;`,
      [
        userId,
        input.resourceId,
        input.title,
        input.description,
        input.purpose,
        input.expectedAttendees,
        start,
        end,
        input.hasEntryFee,
        amount,
        input.entryFeeDetails || null,
        input.isCreditBearing,
        input.participationMode,
        input.maxTeamSize,
        input.feeBasis,
        input.isPublicEvent,
        initialStatus,
        holdExpiresAt,
      ]
    );

    const reservationId = Number(inserted.rows[0].reservation_id);

    await logAudit(client, {
      actorId: userId,
      entityType: 'reservation',
      entityId: reservationId,
      action: hasFee ? 'PAYMENT_HOLD' : 'CONFIRMED',
      details: {
        resourceId: Number(input.resourceId),
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        expectedAttendees: input.expectedAttendees,
        holdExpiresAt: holdExpiresAt ? holdExpiresAt.toISOString() : null,
      },
    });

    await notify(
      client,
      userId,
      hasFee ? 'request_received' : 'booking_confirmed',
      hasFee ? 'Payment hold placed' : 'Booking confirmed',
      hasFee
        ? `${resource.name} · Complete payment within 10 minutes to confirm.`
        : `${resource.name} · ${start.toISOString()}`
    );

    return reservationId;
  });

  return getBookingById(bookingId);
}

async function listMyBookings(userId) {
  const result = await db.query(
    `${BOOKING_SELECT} WHERE r.user_id = $1 ORDER BY r.start_time DESC;`,
    [userId]
  );
  return result.rows.map((row) => toBooking(row));
}

async function listAllBookings({ status, resourceId, from, to } = {}) {
  let sql = `${BOOKING_SELECT} WHERE 1 = 1`;
  const params = [];

  if (status) {
    params.push(status);
    sql += ` AND r.status::text = $${params.length}`;
  }
  if (resourceId) {
    params.push(resourceId);
    sql += ` AND r.resource_id = $${params.length}`;
  }
  if (from) {
    params.push(new Date(from));
    sql += ` AND r.end_time >= $${params.length}`;
  }
  if (to) {
    params.push(new Date(to));
    sql += ` AND r.start_time <= $${params.length}`;
  }

  sql += ' ORDER BY r.start_time DESC LIMIT 200;';
  const result = await db.query(sql, params);
  return result.rows.map((row) => toBooking(row, { includeOwner: true }));
}

async function cancelBooking(reservationId, userId, { reason, isAdmin = false }) {
  await db.withTransaction(async (client) => {
    const result = await client.query(
      `SELECT r.reservation_id, r.user_id, r.status, r.start_time, r.end_time,
              res.name AS resource_name
         FROM reservations r
         JOIN resources res ON res.resource_id = r.resource_id
        WHERE r.reservation_id = $1
        FOR UPDATE OF r;`,
      [reservationId]
    );

    if (result.rowCount === 0) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
    }

    const booking = result.rows[0];
    if (!isAdmin && Number(booking.user_id) !== Number(userId)) {
      throw new AppError(403, 'FORBIDDEN', 'You can only cancel your own bookings.');
    }
    if (booking.status === 'cancelled') {
      throw new AppError(400, 'ALREADY_CANCELLED', 'This booking is already cancelled.');
    }
    if (booking.status === 'completed') {
      throw new AppError(400, 'ALREADY_COMPLETED', 'Completed bookings cannot be cancelled.');
    }

    await client.query(
      `UPDATE reservations
          SET status = 'cancelled', cancellation_reason = $2, cancelled_by = $3
        WHERE reservation_id = $1;`,
      [reservationId, reason, userId]
    );

    await logAudit(client, {
      actorId: userId,
      entityType: 'reservation',
      entityId: Number(reservationId),
      action: 'CANCELLED',
      details: { reason, byAdmin: isAdmin, resourceName: booking.resource_name },
    });

    await notify(
      client,
      booking.user_id,
      'booking_cancelled',
      'Booking cancelled',
      `${booking.resource_name} · ${booking.start_time}`
    );
  });
}

async function payReservation(userId, reservationId, pin, idempotencyKey) {
  if (!pin || !/^\d{4}$/.test(pin)) {
    throw new AppError(400, 'INVALID_PIN_FORMAT', 'Transaction PIN must be exactly 4 numeric digits.');
  }

  // Pre-check: cancel expired hold atomically in its own committed query
  const expiredCheck = await db.query(
    `UPDATE reservations
        SET status = 'cancelled', cancellation_reason = 'Payment hold expired'
      WHERE reservation_id = $1
        AND status = 'payment_hold'
        AND hold_expires_at IS NOT NULL
        AND hold_expires_at <= NOW()
     RETURNING reservation_id;`,
    [reservationId]
  );
  if (expiredCheck.rowCount > 0) {
    throw new AppError(400, 'HOLD_EXPIRED', 'Your temporary payment hold has expired. Please rebook the room.');
  }

  try {
    return await db.withTransaction(async (client) => {
      // 1. Lock wallet
      const walletRes = await client.query(
        `SELECT user_id, balance_paise, pin_hash
           FROM wallets
          WHERE user_id = $1
          FOR UPDATE;`,
        [userId]
      );
      if (walletRes.rowCount === 0) {
        throw new AppError(404, 'WALLET_NOT_FOUND', 'Wallet not found.');
      }
      const wallet = walletRes.rows[0];
      if (!wallet.pin_hash) {
        throw new AppError(400, 'PIN_NOT_SET', 'Transaction PIN has not been set. Please configure your 4-digit PIN first.');
      }

      // 2. Validate PIN
      const pinMatches = await bcrypt.compare(String(pin), wallet.pin_hash);
      if (!pinMatches) {
        throw new AppError(400, 'INVALID_PIN', 'Incorrect 4-digit transaction PIN.');
      }

      // 3. Lock reservation
      const resResult = await client.query(
        `SELECT r.reservation_id, r.user_id, r.status, r.has_entry_fee,
                r.entry_fee_amount, r.hold_expires_at, r.title, res.name AS resource_name
           FROM reservations r
           JOIN resources res ON res.resource_id = r.resource_id
          WHERE r.reservation_id = $1
          FOR UPDATE OF r;`,
        [reservationId]
      );
      if (resResult.rowCount === 0) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Reservation not found.');
      }
      const reservation = resResult.rows[0];

      if (Number(reservation.user_id) !== Number(userId)) {
        throw new AppError(403, 'FORBIDDEN', 'You can only pay for your own booking.');
      }

      if (reservation.status === 'confirmed') {
        throw new AppError(400, 'ALREADY_PAID', 'This reservation is already paid and confirmed.');
      }

      if (reservation.status !== 'payment_hold') {
        throw new AppError(400, 'NOT_IN_PAYMENT_HOLD', 'This reservation is not awaiting payment.');
      }

      // Expiration check (in case hold expired just now)
      if (reservation.hold_expires_at && new Date(reservation.hold_expires_at) <= new Date()) {
        throw new AppError(400, 'HOLD_EXPIRED', 'Your temporary payment hold has expired. Please rebook the room.');
      }

      if (!reservation.has_entry_fee || !reservation.entry_fee_amount) {
        throw new AppError(400, 'NO_FEE_REQUIRED', 'This reservation does not require payment.');
      }

      const amountPaise = Math.round(Number(reservation.entry_fee_amount) * 100);
      if (amountPaise <= 0) {
        throw new AppError(400, 'NO_FEE_REQUIRED', 'This reservation has zero fee.');
      }

      // 4. Atomically debit wallet
      const debitRes = await client.query(
        `UPDATE wallets
          SET balance_paise = balance_paise - $1
        WHERE user_id = $2
          AND balance_paise >= $1
       RETURNING balance_paise;`,
        [amountPaise, userId]
      );

      if (debitRes.rowCount === 0) {
        throw new AppError(
          400,
          'INSUFFICIENT_FUNDS',
          `Insufficient wallet balance. Required: ₹${(amountPaise / 100).toFixed(2)}, Available: ₹${(Number(wallet.balance_paise) / 100).toFixed(2)}.`
        );
      }
      const newBalancePaise = Number(debitRes.rows[0].balance_paise);

      // 5. Create fee_transaction and settle
      const idKey = idempotencyKey || `booking-pay-${reservationId}-${Date.now()}`;
      const txInsert = await client.query(
        `INSERT INTO fee_transactions (
         reservation_id, payer_user_id, kind, amount_paise, status, idempotency_key, provider, provider_reference
       ) VALUES ($1, $2, 'charge', $3, 'initiated', $4, 'campus_wallet', $5)
       RETURNING transaction_id;`,
        [reservationId, userId, amountPaise, idKey, `wallet-tx-${Date.now()}`]
      );
      const txId = Number(txInsert.rows[0].transaction_id);

      await client.query(
        `UPDATE fee_transactions
          SET status = 'succeeded', settled_at = NOW()
        WHERE transaction_id = $1;`,
        [txId]
      );

      await logAudit(client, {
        actorId: userId,
        entityType: 'reservation',
        entityId: Number(reservationId),
        action: 'PAID',
        details: {
          transactionId: txId,
          amountPaise,
          newBalancePaise,
        },
      });

      await notify(
        client,
        userId,
        'booking_confirmed',
        'Booking payment successful',
        `${reservation.title} at ${reservation.resource_name} is now confirmed.`
      );

      return {
        transactionId: txId,
        reservationId: Number(reservationId),
        status: 'confirmed',
        amountPaise,
        amountInr: (amountPaise / 100).toFixed(2),
        walletBalancePaise: newBalancePaise,
        walletBalanceInr: (newBalancePaise / 100).toFixed(2),
      };
    });
  } catch (err) {
    if (err.code === 'HOLD_EXPIRED') {
      await db.query(
        `UPDATE reservations
          SET status = 'cancelled', cancellation_reason = 'Payment hold expired'
        WHERE reservation_id = $1 AND status = 'payment_hold';`,
        [reservationId]
      );
    }
    throw err;
  }
}

module.exports = {
  createBooking,
  getBookingById,
  listMyBookings,
  listAllBookings,
  cancelBooking,
  cleanupExpiredHolds,
  payReservation,
};
