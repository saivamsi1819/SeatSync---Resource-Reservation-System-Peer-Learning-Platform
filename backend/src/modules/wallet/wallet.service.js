const bcrypt = require('bcryptjs');
const db = require('../../config/db');
const config = require('../../config/env');
const { AppError } = require('../../lib/errors');
const { logAudit } = require('../../services/auditService');

async function getWallet(userId) {
  let result = await db.query(
    `SELECT user_id, balance_paise, pin_hash, created_at, updated_at
       FROM wallets
      WHERE user_id = $1;`,
    [userId]
  );

  if (result.rowCount === 0) {
    // Atomically ensure wallet exists for user
    result = await db.query(
      `INSERT INTO wallets (user_id, balance_paise)
       VALUES ($1, 200000)
       ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW()
       RETURNING user_id, balance_paise, pin_hash, created_at, updated_at;`,
      [userId]
    );
  }

  const row = result.rows[0];
  const balancePaise = Number(row.balance_paise);

  return {
    balancePaise,
    balanceInr: (balancePaise / 100).toFixed(2),
    hasPin: Boolean(row.pin_hash),
    updatedAt: row.updated_at,
  };
}

async function setPin(userId, pin) {
  if (!/^\d{4}$/.test(pin)) {
    throw new AppError(400, 'INVALID_PIN_FORMAT', 'Transaction PIN must be exactly 4 numeric digits.');
  }

  const pinHash = await bcrypt.hash(pin, config.BCRYPT_ROUNDS);

  await db.withTransaction(async (client) => {
    // Upsert to ensure wallet row exists
    await client.query(
      `INSERT INTO wallets (user_id, balance_paise, pin_hash)
       VALUES ($1, 200000, $2)
       ON CONFLICT (user_id) DO UPDATE
       SET pin_hash = $2, updated_at = NOW();`,
      [userId, pinHash]
    );

    await logAudit(client, {
      actorId: userId,
      entityType: 'wallet',
      entityId: Number(userId),
      action: 'PIN_UPDATED',
      details: { timestamp: new Date().toISOString() },
    });
  });

  return { success: true, message: 'Transaction PIN configured successfully.' };
}

async function topUpWallet(userId, amountPaise) {
  const amount = Number(amountPaise);
  if (!Number.isInteger(amount) || amount < 100 || amount > 10000000) {
    throw new AppError(400, 'INVALID_AMOUNT', 'Enter a valid amount between ₹1 and ₹100,000.');
  }

  return db.withTransaction(async (client) => {
    // Ensure wallet exists and atomically increment
    let updateRes = await client.query(
      `UPDATE wallets
          SET balance_paise = balance_paise + $1,
              updated_at = NOW()
        WHERE user_id = $2
       RETURNING balance_paise;`,
      [amount, userId]
    );

    if (updateRes.rowCount === 0) {
      updateRes = await client.query(
        `INSERT INTO wallets (user_id, balance_paise)
         VALUES ($1, 200000 + $2)
         RETURNING balance_paise;`,
        [userId, amount]
      );
    }

    const newBalancePaise = Number(updateRes.rows[0].balance_paise);

    await logAudit(client, {
      actorId: userId,
      entityType: 'wallet',
      entityId: Number(userId),
      action: 'TOP_UP',
      details: {
        amountPaise: amount,
        amountInr: (amount / 100).toFixed(2),
        newBalancePaise,
        newBalanceInr: (newBalancePaise / 100).toFixed(2),
      },
    });

    return {
      amountPaise: amount,
      amountInr: (amount / 100).toFixed(2),
      balancePaise: newBalancePaise,
      balanceInr: (newBalancePaise / 100).toFixed(2),
    };
  });
}

async function getTransactions(userId) {
  // 1. Fee transactions where user is the payer (charges & refunds)
  const feeRes = await db.query(
    `SELECT t.transaction_id, t.kind, t.amount_paise, t.status, t.provider, t.settled_at, t.created_at,
            COALESCE(res.title, event_res.title, 'Campus fee') AS title,
            t.registration_id, t.reservation_id
       FROM fee_transactions t
       LEFT JOIN reservations res ON res.reservation_id = t.reservation_id
       LEFT JOIN event_registrations reg ON reg.registration_id = t.registration_id
       LEFT JOIN reservations event_res ON event_res.reservation_id = reg.reservation_id
      WHERE t.payer_user_id = $1
      ORDER BY t.created_at DESC
      LIMIT 50;`,
    [userId]
  );

  // 1b. Event registration fees received / refunded as organizer
  const organizerRes = await db.query(
    `SELECT t.transaction_id, t.kind, t.amount_paise, t.status, t.provider, t.settled_at, t.created_at,
            event_res.title AS title, u.full_name AS participant_name
       FROM fee_transactions t
       JOIN event_registrations reg ON reg.registration_id = t.registration_id
       JOIN reservations event_res ON event_res.reservation_id = reg.reservation_id
       JOIN users u ON u.user_id = t.payer_user_id
      WHERE event_res.user_id = $1
        AND t.payer_user_id <> $1
        AND t.status = 'succeeded'
      ORDER BY t.created_at DESC
      LIMIT 50;`,
    [userId]
  );

  // 2. Top-up logs from audit_logs
  const topUpRes = await db.query(
    `SELECT log_id, action, details, created_at
       FROM audit_logs
      WHERE actor_id = $1 AND entity_type = 'wallet' AND action = 'TOP_UP'
      ORDER BY created_at DESC
      LIMIT 50;`,
    [userId]
  );

  const items = [
    ...feeRes.rows.map((r) => ({
      id: `fee-${r.transaction_id}`,
      type: 'payment',
      title: r.title || (r.registration_id ? 'Event registration' : 'Room reservation'),
      amountPaise: Number(r.amount_paise),
      amountInr: (Number(r.amount_paise) / 100).toFixed(2),
      kind: r.kind, // 'charge' or 'refund'
      status: r.status,
      provider: r.provider,
      createdAt: r.created_at,
      settledAt: r.settled_at,
    })),
    ...organizerRes.rows.map((r) => ({
      id: `org-${r.transaction_id}`,
      type: 'payment',
      title:
        r.kind === 'charge'
          ? `Event fee received · ${r.title} (${r.participant_name})`
          : `Event refund issued · ${r.title} (${r.participant_name})`,
      amountPaise: Number(r.amount_paise),
      amountInr: (Number(r.amount_paise) / 100).toFixed(2),
      kind: r.kind === 'charge' ? 'credit' : 'refund_debit',
      status: r.status,
      provider: r.provider,
      createdAt: r.created_at,
      settledAt: r.settled_at,
    })),
    ...topUpRes.rows.map((r) => ({
      id: `topup-${r.log_id}`,
      type: 'topup',
      title: 'Campus wallet top-up',
      amountPaise: Number(r.details?.amountPaise || 0),
      amountInr: r.details?.amountInr || '0.00',
      kind: 'topup',
      status: 'succeeded',
      provider: 'campus_topup',
      createdAt: r.created_at,
      settledAt: r.created_at,
    })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return items;
}

module.exports = {
  getWallet,
  setPin,
  topUpWallet,
  getTransactions,
};

