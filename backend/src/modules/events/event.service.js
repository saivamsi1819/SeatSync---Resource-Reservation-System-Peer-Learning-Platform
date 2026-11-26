const bcrypt = require('bcryptjs');
const db = require('../../config/db');
const { AppError } = require('../../lib/errors');
const { logAudit } = require('../../services/auditService');

const EVENT_SELECT = `
  SELECT r.reservation_id, r.user_id, r.title, r.description, r.purpose,
         r.expected_attendees, r.start_time, r.end_time, r.has_entry_fee,
         r.entry_fee_amount, r.entry_fee_details, r.participation_mode, r.status,
         res.name AS resource_name, res.code AS resource_code, res.kind,
         u.full_name AS organizer_name,
         COALESCE(
           (SELECT SUM(er.team_size)
              FROM event_registrations er
             WHERE er.reservation_id = r.reservation_id
               AND er.status IN ('pending_payment', 'confirmed')),
           0
         )::int AS registered_count
    FROM reservations r
    JOIN resources res ON res.resource_id = r.resource_id
    JOIN users u ON u.user_id = r.user_id
`;

function map(row) {
  return {
    eventId: Number(row.reservation_id),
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
    participationMode: row.participation_mode,
    registeredCount: row.registered_count,
    organizer: {
      userId: Number(row.user_id),
      name: row.organizer_name,
    },
    venue: {
      name: row.resource_name,
      code: row.resource_code,
      kind: row.kind,
    },
  };
}

async function notify(client, userId, type, title, body) {
  await client.query(
    `INSERT INTO notifications (user_id, type, title, body)
     VALUES ($1, $2, $3, $4);`,
    [userId, type, title, body]
  );
}

async function listEvents() {
  const r = await db.query(
    `${EVENT_SELECT}
      WHERE r.is_public_event
        AND r.status = 'confirmed'
        AND r.end_time > NOW()
      ORDER BY r.start_time;`
  );
  return r.rows.map(map);
}

async function getEvent(eventId) {
  const r = await db.query(
    `${EVENT_SELECT}
      WHERE r.reservation_id = $1
        AND r.is_public_event;`,
    [eventId]
  );
  if (!r.rowCount) {
    throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');
  }
  return map(r.rows[0]);
}

async function register(userId, eventId) {
  return db.withTransaction(async (client) => {
    const e = await client.query(
      `SELECT r.reservation_id, r.user_id, r.title, r.participation_mode,
              r.has_entry_fee, r.entry_fee_amount
         FROM reservations r
        WHERE r.reservation_id = $1
          AND r.is_public_event
          AND r.status = 'confirmed'
          AND r.start_time > NOW()
        FOR UPDATE;`,
      [eventId]
    );

    if (!e.rowCount) {
      throw new AppError(404, 'EVENT_NOT_FOUND', 'This event is unavailable for registration.');
    }
    const event = e.rows[0];

    if (Number(event.user_id) === Number(userId)) {
      throw new AppError(400, 'OWN_EVENT', 'Organizers cannot register for their own event.');
    }

    const hasFee = Boolean(event.has_entry_fee && Number(event.entry_fee_amount) > 0);
    const amountPaise = hasFee ? Math.round(Number(event.entry_fee_amount) * 100) : 0;
    const initialStatus = hasFee ? 'pending_payment' : 'confirmed';

    let registration;
    try {
      registration = await client.query(
        `INSERT INTO event_registrations
           (reservation_id, leader_user_id, participation_mode, team_size, amount_paise, status)
         VALUES ($1, $2, 'individual', 1, $3, $4)
         RETURNING registration_id;`,
        [eventId, userId, amountPaise, initialStatus]
      );
    } catch (err) {
      if (err.code === '23505') {
        throw new AppError(409, 'ALREADY_REGISTERED', 'You are already registered for this event.');
      }
      throw err;
    }

    const id = Number(registration.rows[0].registration_id);
    const me = await client.query('SELECT full_name, roll_number FROM users WHERE user_id = $1;', [userId]);

    await client.query(
      `INSERT INTO registration_members (registration_id, user_id, roll_number, member_name, is_leader)
       VALUES ($1, $2, $3, $4, TRUE);`,
      [id, userId, me.rows[0].roll_number, me.rows[0].full_name]
    );

    await logAudit(client, {
      actorId: userId,
      entityType: 'event_registration',
      entityId: id,
      action: 'REGISTERED',
      details: { eventId, amountPaise, hasFee },
    });

    await notify(
      client,
      event.user_id,
      'request_received',
      'New event registration',
      `A student registered for “${event.title}”.`
    );

    return {
      registrationId: id,
      eventId: Number(eventId),
      paymentRequired: hasFee,
      amountPaise,
      amountInr: (amountPaise / 100).toFixed(2),
      status: initialStatus,
      title: event.title,
    };
  });
}

async function creditWallet(client, userId, amountPaise) {
  const res = await client.query(
    `INSERT INTO wallets (user_id, balance_paise)
     VALUES ($1, 200000 + $2)
     ON CONFLICT (user_id) DO UPDATE
     SET balance_paise = wallets.balance_paise + $2, updated_at = NOW()
     RETURNING balance_paise;`,
    [userId, amountPaise]
  );
  return Number(res.rows[0].balance_paise);
}

async function debitOrganizerForRefund(client, organizerId, amountPaise) {
  await client.query(
    `UPDATE wallets
        SET balance_paise = balance_paise - LEAST(balance_paise, $1),
            updated_at = NOW()
      WHERE user_id = $2;`,
    [amountPaise, organizerId]
  );
}

async function settleRefundForRegistration(
  client,
  { registrationId, organizerId, eventId, eventTitle, actorId, reason }
) {
  const chargeRes = await client.query(
    `SELECT transaction_id, payer_user_id, amount_paise
       FROM fee_transactions
      WHERE registration_id = $1
        AND kind = 'charge'
        AND status = 'succeeded'
      ORDER BY transaction_id DESC
      LIMIT 1
      FOR UPDATE;`,
    [registrationId]
  );

  if (chargeRes.rowCount === 0) {
    await client.query(
      "UPDATE event_registrations SET status = 'cancelled' WHERE registration_id = $1;",
      [registrationId]
    );
    return { refunded: false, amountPaise: 0 };
  }

  const charge = chargeRes.rows[0];
  const existingRefund = await client.query(
    `SELECT transaction_id
       FROM fee_transactions
      WHERE registration_id = $1
        AND kind = 'refund'
        AND status = 'succeeded'
      LIMIT 1;`,
    [registrationId]
  );

  if (existingRefund.rowCount > 0) {
    return { refunded: false, amountPaise: 0 };
  }

  const amountPaise = Number(charge.amount_paise);
  const participantId = Number(charge.payer_user_id);

  await creditWallet(client, participantId, amountPaise);
  if (Number(organizerId) !== participantId) {
    await debitOrganizerForRefund(client, organizerId, amountPaise);
  }

  const idKey = `refund-reg-${registrationId}-${Date.now()}`;
  const txInsert = await client.query(
    `INSERT INTO fee_transactions (
       registration_id, payer_user_id, kind, amount_paise, status,
       parent_transaction_id, idempotency_key, provider, provider_reference
     ) VALUES ($1, $2, 'refund', $3, 'initiated', $4, $5, 'campus_wallet', $6)
     RETURNING transaction_id;`,
    [
      registrationId,
      participantId,
      amountPaise,
      charge.transaction_id,
      idKey,
      `wallet-refund-${Date.now()}`,
    ]
  );
  const refundTxId = Number(txInsert.rows[0].transaction_id);

  await client.query(
    `UPDATE fee_transactions
        SET status = 'succeeded', settled_at = NOW()
      WHERE transaction_id = $1;`,
    [refundTxId]
  );

  await logAudit(client, {
    actorId: actorId ?? participantId,
    entityType: 'event_registration',
    entityId: Number(registrationId),
    action: 'REFUNDED',
    details: {
      eventId: Number(eventId),
      refundTransactionId: refundTxId,
      amountPaise,
      reason: reason || 'Registration cancelled',
    },
  });

  await notify(
    client,
    participantId,
    'request_accepted',
    'Event fee refunded',
    `₹${(amountPaise / 100).toFixed(2)} for “${eventTitle}” was refunded to your Campus Wallet.`
  );

  return { refunded: true, amountPaise };
}

async function payRegistration(userId, eventId, registrationId, pin, idempotencyKey) {
  if (!pin || !/^\d{4}$/.test(pin)) {
    throw new AppError(400, 'INVALID_PIN_FORMAT', 'Transaction PIN must be exactly 4 numeric digits.');
  }

  return db.withTransaction(async (client) => {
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

    // 3. Lock registration
    const regRes = await client.query(
      `SELECT reg.registration_id, reg.reservation_id, reg.leader_user_id,
              reg.amount_paise, reg.status, r.title AS event_title,
              r.user_id AS organizer_id
         FROM event_registrations reg
         JOIN reservations r ON r.reservation_id = reg.reservation_id
        WHERE reg.registration_id = $1
        FOR UPDATE OF reg;`,
      [registrationId]
    );
    if (regRes.rowCount === 0) {
      throw new AppError(404, 'REGISTRATION_NOT_FOUND', 'Event registration not found.');
    }
    const reg = regRes.rows[0];

    if (Number(reg.reservation_id) !== Number(eventId)) {
      throw new AppError(400, 'EVENT_MISMATCH', 'Registration does not match this event.');
    }

    if (Number(reg.leader_user_id) !== Number(userId)) {
      throw new AppError(403, 'FORBIDDEN', 'You can only pay for your own registration.');
    }

    if (reg.status === 'confirmed') {
      throw new AppError(400, 'ALREADY_PAID', 'This registration is already paid and confirmed.');
    }

    if (reg.status !== 'pending_payment') {
      throw new AppError(400, 'REGISTRATION_INELIGIBLE', 'This registration is no longer eligible for payment.');
    }

    const amountPaise = Number(reg.amount_paise);
    if (amountPaise <= 0) {
      throw new AppError(400, 'NO_PAYMENT_REQUIRED', 'This registration does not require payment.');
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
    const organizerId = Number(reg.organizer_id);

    // 4b. Atomically credit organizer wallet
    if (organizerId !== Number(userId)) {
      await creditWallet(client, organizerId, amountPaise);
    }

    // 5. Create fee_transaction and settle
    const idKey = idempotencyKey || `event-reg-${registrationId}-${Date.now()}`;
    const txInsert = await client.query(
      `INSERT INTO fee_transactions (
         registration_id, payer_user_id, kind, amount_paise, status, idempotency_key, provider, provider_reference
       ) VALUES ($1, $2, 'charge', $3, 'initiated', $4, 'campus_wallet', $5)
       RETURNING transaction_id;`,
      [registrationId, userId, amountPaise, idKey, `wallet-tx-${Date.now()}`]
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
      entityType: 'event_registration',
      entityId: Number(registrationId),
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
      'request_accepted',
      'Event registration confirmed',
      `Payment of ₹${(amountPaise / 100).toFixed(2)} for “${reg.event_title}” was successful.`
    );

    if (organizerId !== Number(userId)) {
      await notify(
        client,
        organizerId,
        'request_accepted',
        'Event fee received',
        `₹${(amountPaise / 100).toFixed(2)} was credited to your Campus Wallet for “${reg.event_title}”.`
      );
    }

    return {
      transactionId: txId,
      registrationId: Number(registrationId),
      status: 'confirmed',
      amountPaise,
      amountInr: (amountPaise / 100).toFixed(2),
      walletBalancePaise: newBalancePaise,
      walletBalanceInr: (newBalancePaise / 100).toFixed(2),
    };
  });
}

async function organizerEvents(userId) {
  const r = await db.query(
    `${EVENT_SELECT}
      WHERE r.user_id = $1
        AND r.is_public_event
      ORDER BY r.start_time DESC;`,
    [userId]
  );
  return r.rows.map(map);
}

async function myRegistrations(userId) {
  const r = await db.query(
    `SELECT er.registration_id, er.reservation_id, er.status, er.amount_paise,
            r.title AS event_title, r.start_time, r.end_time, res.name AS venue_name
       FROM event_registrations er
       JOIN reservations r ON r.reservation_id = er.reservation_id
       JOIN resources res ON res.resource_id = r.resource_id
      WHERE er.leader_user_id = $1
        AND er.status IN ('pending_payment', 'confirmed')
      ORDER BY er.created_at DESC;`,
    [userId]
  );
  return r.rows.map((x) => ({
    registrationId: Number(x.registration_id),
    eventId: Number(x.reservation_id),
    status: x.status,
    amountPaise: Number(x.amount_paise),
    amountInr: (Number(x.amount_paise) / 100).toFixed(2),
    eventTitle: x.event_title,
    venueName: x.venue_name,
    startTime: x.start_time,
    endTime: x.end_time,
  }));
}

async function unregister(userId, registrationId) {
  return db.withTransaction(async (client) => {
    const r = await client.query(
      `SELECT er.registration_id, er.reservation_id, er.status, er.leader_user_id,
              res.user_id AS organizer_id, res.title AS event_title
         FROM event_registrations er
         JOIN reservations res ON res.reservation_id = er.reservation_id
        WHERE er.registration_id = $1
        FOR UPDATE OF er;`,
      [registrationId]
    );
    if (!r.rowCount) {
      throw new AppError(404, 'REGISTRATION_NOT_FOUND', 'Event registration not found.');
    }
    const row = r.rows[0];
    if (Number(row.leader_user_id) !== Number(userId)) {
      throw new AppError(403, 'FORBIDDEN', 'You can only cancel your own event registration.');
    }
    if (!['pending_payment', 'confirmed'].includes(row.status)) {
      throw new AppError(400, 'REGISTRATION_INACTIVE', 'This registration is no longer active.');
    }

    const { refunded, amountPaise } = await settleRefundForRegistration(client, {
      registrationId: Number(registrationId),
      organizerId: Number(row.organizer_id),
      eventId: Number(row.reservation_id),
      eventTitle: row.event_title,
      actorId: userId,
      reason: 'User unregistered from event',
    });

    await logAudit(client, {
      actorId: userId,
      entityType: 'event_registration',
      entityId: Number(registrationId),
      action: 'UNREGISTERED',
      details: { eventId: Number(row.reservation_id), refunded, amountPaise },
    });

    return { refunded, amountPaise };
  });
}

async function refundEventRegistrations(client, reservationId, reason, actorId) {
  const resRow = await client.query(
    `SELECT user_id, title
       FROM reservations
      WHERE reservation_id = $1;`,
    [reservationId]
  );
  if (resRow.rowCount === 0) return 0;

  const { user_id: organizerId, title: eventTitle } = resRow.rows[0];
  const regs = await client.query(
    `SELECT registration_id, leader_user_id, status
       FROM event_registrations
      WHERE reservation_id = $1
        AND status IN ('pending_payment', 'confirmed')
      FOR UPDATE;`,
    [reservationId]
  );

  let refundedCount = 0;
  for (const reg of regs.rows) {
    const { refunded } = await settleRefundForRegistration(client, {
      registrationId: Number(reg.registration_id),
      organizerId: Number(organizerId),
      eventId: Number(reservationId),
      eventTitle,
      actorId,
      reason: reason || 'Event cancelled',
    });
    if (refunded) {
      refundedCount += 1;
    } else if (reg.status === 'confirmed') {
      await notify(
        client,
        Number(reg.leader_user_id),
        'booking_cancelled',
        'Event cancelled',
        `“${eventTitle}” was cancelled${reason ? `: ${reason}` : '.'}`
      );
    }
  }
  return refundedCount;
}

module.exports = {
  listEvents,
  getEvent,
  register,
  payRegistration,
  organizerEvents,
  myRegistrations,
  unregister,
  refundEventRegistrations,
};
