const db = require('../../config/db');
const { AppError } = require('../../lib/errors');
const { logAudit } = require('../../services/auditService');

function formatEquipment(r) {
  return {
    equipmentId: Number(r.equipment_id),
    name: r.name,
    category: r.category,
    description: r.description,
    totalQuantity: Number(r.total_quantity),
    availableQuantity: Number(r.available_quantity),
    isActive: Boolean(r.is_active),
  };
}

async function list() {
  const r = await db.query(
    'SELECT equipment_id, name, category, description, total_quantity, available_quantity, is_active FROM equipment WHERE is_active ORDER BY category, name'
  );
  return r.rows.map(formatEquipment);
}

async function mine(userId) {
  const r = await db.query(
    `SELECT l.loan_id, l.equipment_id, l.quantity, l.purpose, l.status,
            l.borrowed_at, l.due_at, l.returned_at,
            e.name AS equipment_name, e.category
       FROM equipment_loans l
       JOIN equipment e ON e.equipment_id = l.equipment_id
      WHERE l.user_id = $1
      ORDER BY l.borrowed_at DESC`,
    [userId]
  );

  return r.rows.map((x) => ({
    loanId: Number(x.loan_id),
    equipmentId: Number(x.equipment_id),
    equipment: { name: x.equipment_name, category: x.category },
    quantity: Number(x.quantity),
    purpose: x.purpose,
    status: x.status === 'active' && new Date(x.due_at) < new Date() ? 'overdue' : x.status,
    borrowedAt: x.borrowed_at,
    dueAt: x.due_at,
    returnedAt: x.returned_at,
  }));
}

async function borrow(userId, input) {
  // Parse date flexibly: allow YYYY-MM-DD (sets to end of day) or ISO/datetime-local
  let due = new Date(input.dueAt);
  if (/^\d{4}-\d{2}-\d{2}$/.test(input.dueAt.trim())) {
    due = new Date(`${input.dueAt.trim()}T23:59:59+05:30`);
  }

  if (Number.isNaN(due.getTime())) {
    throw new AppError(400, 'INVALID_DUE_DATE', 'Please provide a valid return date.');
  }

  // Grace allowance of 1 minute for clock variance
  const now = new Date(Date.now() - 60000);
  if (due <= now) {
    throw new AppError(400, 'INVALID_DUE_DATE', 'Choose a return due date and time in the future.');
  }

  return db.withTransaction(async (client) => {
    const r = await client.query(
      'SELECT equipment_id, name, available_quantity, is_active FROM equipment WHERE equipment_id = $1 FOR UPDATE',
      [input.equipmentId]
    );

    if (!r.rowCount) {
      throw new AppError(404, 'EQUIPMENT_NOT_FOUND', 'Equipment item not found.');
    }

    const item = r.rows[0];
    if (!item.is_active) {
      throw new AppError(400, 'EQUIPMENT_INACTIVE', 'This equipment is currently not available for loans.');
    }

    if (item.available_quantity < input.quantity) {
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK',
        `Only ${item.available_quantity} unit(s) available for "${item.name}".`
      );
    }

    const loan = await client.query(
      `INSERT INTO equipment_loans (equipment_id, user_id, quantity, purpose, due_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING loan_id`,
      [input.equipmentId, userId, input.quantity, input.purpose.trim(), due]
    );

    await client.query(
      'UPDATE equipment SET available_quantity = available_quantity - $2 WHERE equipment_id = $1',
      [input.equipmentId, input.quantity]
    );

    const id = Number(loan.rows[0].loan_id);
    await logAudit(client, {
      actorId: userId,
      entityType: 'equipment_loan',
      entityId: id,
      action: 'BORROWED',
      details: {
        equipmentId: input.equipmentId,
        equipmentName: item.name,
        quantity: input.quantity,
        dueAt: due.toISOString(),
      },
    });

    return id;
  });
}

async function returnLoan(userId, loanId) {
  return db.withTransaction(async (client) => {
    const r = await client.query(
      'SELECT loan_id, equipment_id, quantity, status, user_id FROM equipment_loans WHERE loan_id = $1 FOR UPDATE',
      [loanId]
    );

    if (!r.rowCount) {
      throw new AppError(404, 'LOAN_NOT_FOUND', 'Loan record not found.');
    }

    const loan = r.rows[0];
    if (Number(loan.user_id) !== Number(userId)) {
      throw new AppError(403, 'FORBIDDEN', 'You can only return your own equipment loans.');
    }

    if (loan.status === 'returned') {
      throw new AppError(400, 'ALREADY_RETURNED', 'This equipment loan has already been marked as returned.');
    }

    await client.query(
      "UPDATE equipment_loans SET status = 'returned', returned_at = NOW() WHERE loan_id = $1",
      [loanId]
    );

    await client.query(
      'UPDATE equipment SET available_quantity = available_quantity + $2 WHERE equipment_id = $1',
      [loan.equipment_id, loan.quantity]
    );

    await logAudit(client, {
      actorId: userId,
      entityType: 'equipment_loan',
      entityId: Number(loanId),
      action: 'RETURNED',
      details: { equipmentId: Number(loan.equipment_id), quantity: loan.quantity },
    });
  });
}

module.exports = { list, mine, borrow, returnLoan };
