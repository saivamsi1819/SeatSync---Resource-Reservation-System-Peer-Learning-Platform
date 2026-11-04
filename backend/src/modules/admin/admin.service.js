const db = require('../../config/db');
const { AppError } = require('../../lib/errors');
const { logAudit } = require('../../services/auditService');

async function getOverview() {
  const statsRes = await db.query(`
    SELECT
      (SELECT count(*)::int FROM users WHERE role = 'student') AS total_students,
      (SELECT count(*)::int FROM resources WHERE is_active = TRUE) AS active_resources,
      (SELECT count(*)::int FROM reservations WHERE status = 'confirmed') AS confirmed_reservations,
      (SELECT count(*)::int FROM reservations WHERE status = 'confirmed' AND start_time > NOW()) AS upcoming_reservations,
      (SELECT count(*)::int FROM equipment_loans WHERE status = 'active') AS active_loans,
      (SELECT count(*)::int FROM equipment_loans WHERE status = 'active' AND due_at < NOW()) AS overdue_loans,
      (SELECT count(*)::int FROM learning_listings WHERE status = 'published') AS open_listings,
      (SELECT count(*)::int FROM reservations WHERE is_public_event = TRUE AND status = 'confirmed' AND start_time > NOW()) AS upcoming_events,
      (SELECT COALESCE(SUM(amount_paise), 0)::bigint FROM fee_transactions WHERE kind = 'charge' AND status = 'succeeded') AS total_fees_collected_paise
  `);

  const utilizationRes = await db.query(`
    SELECT resource_id, code, name, kind, capacity, total_bookings, booked_hours, next_booking_at
    FROM v_resource_utilization
    ORDER BY total_bookings DESC, name ASC
    LIMIT 10
  `);

  const recentAuditRes = await db.query(`
    SELECT a.log_id, a.actor_id, u.full_name AS actor_name, u.roll_number AS actor_roll,
           a.entity_type, a.entity_id, a.action, a.details, a.created_at
    FROM audit_logs a
    LEFT JOIN users u ON u.user_id = a.actor_id
    ORDER BY a.created_at DESC
    LIMIT 8
  `);

  const stats = statsRes.rows[0];

  return {
    metrics: {
      totalStudents: stats.total_students,
      activeResources: stats.active_resources,
      confirmedReservations: stats.confirmed_reservations,
      upcomingReservations: stats.upcoming_reservations,
      activeLoans: stats.active_loans,
      overdueLoans: stats.overdue_loans,
      openListings: stats.open_listings,
      upcomingEvents: stats.upcoming_events,
      totalFeesCollectedPaise: Number(stats.total_fees_collected_paise),
      totalFeesCollectedInr: Number(stats.total_fees_collected_paise) / 100,
    },
    topUtilizedResources: utilizationRes.rows.map((r) => ({
      resourceId: Number(r.resource_id),
      code: r.code,
      name: r.name,
      kind: r.kind,
      capacity: Number(r.capacity),
      totalBookings: Number(r.total_bookings),
      bookedHours: Number(r.booked_hours),
      nextBookingAt: r.next_booking_at,
    })),
    recentAudit: recentAuditRes.rows.map((a) => ({
      logId: Number(a.log_id),
      actorId: a.actor_id ? Number(a.actor_id) : null,
      actorName: a.actor_name,
      actorRoll: a.actor_roll,
      entityType: a.entity_type,
      entityId: a.entity_id ? Number(a.entity_id) : null,
      action: a.action,
      details: a.details,
      createdAt: a.created_at,
    })),
  };
}

async function listUsers() {
  const result = await db.query(`
    SELECT u.user_id, u.full_name, u.first_name, u.middle_name, u.last_name, u.email,
           u.role, u.roll_number, u.department, u.admission_year, u.program_code,
           u.is_active, u.created_at,
           (SELECT count(*)::int FROM reservations r WHERE r.user_id = u.user_id) AS total_bookings,
           (SELECT count(*)::int FROM equipment_loans el WHERE el.user_id = u.user_id) AS total_loans
    FROM users u
    ORDER BY u.created_at DESC
  `);

  return result.rows.map((u) => ({
    userId: Number(u.user_id),
    fullName: u.full_name,
    firstName: u.first_name,
    middleName: u.middle_name,
    lastName: u.last_name,
    email: u.email,
    role: u.role,
    rollNumber: u.roll_number,
    department: u.department,
    admissionYear: u.admission_year,
    programCode: u.program_code,
    isActive: Boolean(u.is_active),
    createdAt: u.created_at,
    totalBookings: Number(u.total_bookings || 0),
    totalLoans: Number(u.total_loans || 0),
  }));
}

async function toggleUserStatus(adminUserId, targetUserId, input) {
  return db.withTransaction(async (client) => {
    const target = await client.query('SELECT user_id, role, full_name, email FROM users WHERE user_id = $1 FOR UPDATE', [targetUserId]);
    if (!target.rowCount) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    const user = target.rows[0];

    if (user.role === 'admin') {
      throw new AppError(400, 'ADMIN_IMMUTABLE', 'The administrator account status cannot be toggled.');
    }

    await client.query('UPDATE users SET is_active = $1, updated_at = NOW() WHERE user_id = $2', [input.isActive, targetUserId]);

    if (!input.isActive) {
      await client.query('UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [targetUserId]);
    }

    await logAudit(client, {
      actorId: adminUserId,
      entityType: 'user',
      entityId: Number(targetUserId),
      action: input.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      details: { reason: input.reason || null },
    });

    return { userId: Number(targetUserId), isActive: input.isActive };
  });
}

async function listAdminEquipment() {
  const result = await db.query(`
    SELECT equipment_id, name, category, description, total_quantity, available_quantity, is_active, created_at, updated_at
    FROM equipment
    ORDER BY category, name
  `);

  return result.rows.map((r) => ({
    equipmentId: Number(r.equipment_id),
    name: r.name,
    category: r.category,
    description: r.description,
    totalQuantity: Number(r.total_quantity),
    availableQuantity: Number(r.available_quantity),
    isActive: Boolean(r.is_active),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

async function createEquipment(adminUserId, input) {
  return db.withTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO equipment (name, category, description, total_quantity, available_quantity)
       VALUES ($1, $2, $3, $4, $4)
       RETURNING equipment_id`,
      [input.name, input.category, input.description, input.totalQuantity]
    );

    const id = Number(inserted.rows[0].equipment_id);
    await logAudit(client, {
      actorId: adminUserId,
      entityType: 'equipment',
      entityId: id,
      action: 'CREATED',
      details: input,
    });

    return id;
  });
}

async function updateEquipment(adminUserId, equipmentId, input) {
  return db.withTransaction(async (client) => {
    const target = await client.query('SELECT * FROM equipment WHERE equipment_id = $1 FOR UPDATE', [equipmentId]);
    if (!target.rowCount) throw new AppError(404, 'EQUIPMENT_NOT_FOUND', 'Equipment item not found.');
    const cur = target.rows[0];

    let newTotal = cur.total_quantity;
    let newAvailable = cur.available_quantity;

    if (input.totalQuantity !== undefined) {
      const diff = input.totalQuantity - cur.total_quantity;
      newTotal = input.totalQuantity;
      newAvailable = cur.available_quantity + diff;
      if (newAvailable < 0) {
        throw new AppError(400, 'INVALID_QUANTITY', 'Cannot reduce total stock below the number of currently active loans.');
      }
    }

    const name = input.name !== undefined ? input.name : cur.name;
    const category = input.category !== undefined ? input.category : cur.category;
    const description = input.description !== undefined ? input.description : cur.description;
    const isActive = input.isActive !== undefined ? input.isActive : cur.is_active;

    await client.query(
      `UPDATE equipment
       SET name = $1, category = $2, description = $3, total_quantity = $4, available_quantity = $5, is_active = $6, updated_at = NOW()
       WHERE equipment_id = $7`,
      [name, category, description, newTotal, newAvailable, isActive, equipmentId]
    );

    await logAudit(client, {
      actorId: adminUserId,
      entityType: 'equipment',
      entityId: Number(equipmentId),
      action: 'UPDATED',
      details: input,
    });

    return { equipmentId: Number(equipmentId) };
  });
}

async function deleteEquipment(adminUserId, equipmentId) {
  return db.withTransaction(async (client) => {
    const target = await client.query(
      'SELECT equipment_id, name, total_quantity, available_quantity FROM equipment WHERE equipment_id = $1 FOR UPDATE',
      [equipmentId]
    );
    if (!target.rowCount) throw new AppError(404, 'EQUIPMENT_NOT_FOUND', 'Equipment item not found.');
    const item = target.rows[0];

    // Check if there are active loans out
    const activeLoans = await client.query(
      "SELECT count(*)::int AS count FROM equipment_loans WHERE equipment_id = $1 AND status = 'active'",
      [equipmentId]
    );
    if (activeLoans.rows[0].count > 0) {
      throw new AppError(
        400,
        'ACTIVE_LOANS_EXIST',
        `Cannot remove "${item.name}" while ${activeLoans.rows[0].count} item(s) are currently on loan. Please wait for returns first.`
      );
    }

    // Check if historical loans exist
    const historicalLoans = await client.query(
      'SELECT count(*)::int AS count FROM equipment_loans WHERE equipment_id = $1',
      [equipmentId]
    );

    if (historicalLoans.rows[0].count === 0) {
      // No loan history: clean hard delete
      await client.query('DELETE FROM equipment WHERE equipment_id = $1', [equipmentId]);
    } else {
      // Has past loan records: deactivate from active catalogue to preserve past loan logs
      await client.query(
        'UPDATE equipment SET is_active = FALSE, available_quantity = 0, updated_at = NOW() WHERE equipment_id = $1',
        [equipmentId]
      );
    }

    await logAudit(client, {
      actorId: adminUserId,
      entityType: 'equipment',
      entityId: Number(equipmentId),
      action: 'DELETED',
      details: { name: item.name },
    });

    return { equipmentId: Number(equipmentId), name: item.name };
  });
}

async function listAllLoans() {
  const result = await db.query(`
    SELECT l.loan_id, l.equipment_id, l.user_id, l.quantity, l.purpose, l.status,
           l.borrowed_at, l.due_at, l.returned_at,
           e.name AS equipment_name, e.category,
           u.full_name AS borrower_name, u.roll_number AS borrower_roll, u.email AS borrower_email
    FROM equipment_loans l
    JOIN equipment e ON e.equipment_id = l.equipment_id
    JOIN users u ON u.user_id = l.user_id
    ORDER BY l.borrowed_at DESC
  `);

  return result.rows.map((x) => ({
    loanId: Number(x.loan_id),
    equipmentId: Number(x.equipment_id),
    equipmentName: x.equipment_name,
    category: x.category,
    borrowerName: x.borrower_name,
    borrowerRoll: x.borrower_roll,
    borrowerEmail: x.borrower_email,
    quantity: Number(x.quantity),
    purpose: x.purpose,
    status: x.status === 'active' && new Date(x.due_at) < new Date() ? 'overdue' : x.status,
    borrowedAt: x.borrowed_at,
    dueAt: x.due_at,
    returnedAt: x.returned_at,
  }));
}

async function cancelMaintenance(adminUserId, maintenanceId) {
  return db.withTransaction(async (client) => {
    const target = await client.query('SELECT maintenance_id, resource_id, start_time, end_time FROM resource_maintenance WHERE maintenance_id = $1', [maintenanceId]);
    if (!target.rowCount) throw new AppError(404, 'MAINTENANCE_NOT_FOUND', 'Maintenance window not found.');
    await client.query('DELETE FROM resource_maintenance WHERE maintenance_id = $1', [maintenanceId]);
    await logAudit(client, {
      actorId: adminUserId,
      entityType: 'maintenance',
      entityId: Number(maintenanceId),
      action: 'CANCELLED',
      details: target.rows[0],
    });
  });
}

/* ============================================================================
   DBMS Lab & Demonstration Services (Admin-Only)
   ============================================================================ */

async function getLabTables() {
  const result = await db.query(`
    SELECT
      c.relname AS table_name,
      s.n_live_tup AS row_count,
      pg_size_pretty(pg_total_relation_size(c.oid)) AS total_size,
      pg_size_pretty(pg_relation_size(c.oid)) AS table_size,
      pg_size_pretty(pg_total_relation_size(c.oid) - pg_relation_size(c.oid)) AS index_size
    FROM pg_stat_user_tables s
    JOIN pg_class c ON c.oid = s.relid
    WHERE s.schemaname = 'public'
    ORDER BY pg_total_relation_size(c.oid) DESC
  `);

  return result.rows.map((r) => ({
    tableName: r.table_name,
    rowCount: Number(r.row_count || 0),
    totalSize: r.total_size,
    tableSize: r.table_size,
    indexSize: r.index_size,
  }));
}

async function getLabIndexes() {
  const result = await db.query(`
    SELECT
      tablename AS table_name,
      indexname AS index_name,
      indexdef AS definition
    FROM pg_indexes
    WHERE schemaname = 'public'
    ORDER BY tablename ASC, indexname ASC
  `);

  return result.rows.map((r) => {
    let type = 'btree';
    const def = (r.definition || '').toLowerCase();
    if (def.includes('using gist')) type = 'gist';
    else if (def.includes('using gin')) type = 'gin';
    else if (def.includes('using btree')) type = 'btree';

    const isUnique = def.includes('create unique index');
    return {
      tableName: r.table_name,
      indexName: r.index_name,
      type,
      isUnique,
      definition: r.definition,
    };
  });
}

async function getLabConstraints() {
  const result = await db.query(`
    SELECT
      c.conname AS constraint_name,
      c.conrelid::regclass::text AS table_name,
      c.contype AS constraint_type,
      pg_get_constraintdef(c.oid) AS definition
    FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = 'public'
    ORDER BY table_name ASC, constraint_name ASC
  `);

  const typeMap = {
    p: 'PRIMARY KEY',
    u: 'UNIQUE',
    c: 'CHECK',
    f: 'FOREIGN KEY',
    x: 'EXCLUSION (GiST)',
    t: 'TRIGGER CONSTRAINT',
  };

  return result.rows.map((r) => ({
    constraintName: r.constraint_name,
    tableName: r.table_name,
    type: typeMap[r.constraint_type] || r.constraint_type,
    definition: r.definition,
  }));
}

async function getLabAuditLogs(limit = 50, offset = 0, entityType = null) {
  const params = [limit, offset];
  let sql = `
    SELECT a.log_id, a.actor_id, u.full_name AS actor_name, u.roll_number AS actor_roll,
           u.role AS actor_role, a.entity_type, a.entity_id, a.action, a.details, a.created_at
    FROM audit_logs a
    LEFT JOIN users u ON u.user_id = a.actor_id
  `;

  if (entityType) {
    params.push(entityType);
    sql += ` WHERE a.entity_type = $${params.length}`;
  }

  sql += ` ORDER BY a.created_at DESC LIMIT $1 OFFSET $2`;

  const result = await db.query(sql, params);
  const countRes = await db.query(
    entityType ? 'SELECT count(*)::int FROM audit_logs WHERE entity_type = $1' : 'SELECT count(*)::int FROM audit_logs',
    entityType ? [entityType] : []
  );

  return {
    total: countRes.rows[0].count,
    logs: result.rows.map((a) => ({
      logId: Number(a.log_id),
      actorId: a.actor_id ? Number(a.actor_id) : null,
      actorName: a.actor_name,
      actorRoll: a.actor_roll,
      actorRole: a.actor_role,
      entityType: a.entity_type,
      entityId: a.entity_id ? Number(a.entity_id) : null,
      action: a.action,
      details: a.details,
      createdAt: a.created_at,
    })),
  };
}

async function explainQuery(rawQuery) {
  const trimmed = rawQuery.trim();
  // Security guard: must be strictly a read-only SELECT query
  if (!trimmed.toLowerCase().startsWith('select')) {
    throw new AppError(400, 'UNSUPPORTED_QUERY', 'Only read-only SELECT queries are allowed in EXPLAIN.');
  }
  if (trimmed.includes(';') && trimmed.slice(0, -1).includes(';')) {
    throw new AppError(400, 'INVALID_SQL', 'Multiple statements are forbidden.');
  }

  const explainSql = `EXPLAIN (ANALYZE, FORMAT JSON) ${trimmed}`;
  const start = Date.now();
  const result = await db.query(explainSql);
  const durationMs = Date.now() - start;

  const planObj = result.rows[0]['QUERY PLAN'][0];

  return {
    query: trimmed,
    durationMs,
    plan: planObj,
    planningTimeMs: planObj['Planning Time'],
    executionTimeMs: planObj['Execution Time'],
  };
}

async function getConcurrencyStatus() {
  // Inspects the active triggers and exclusion constraints
  const exclusionRes = await db.query(`
    SELECT conname, pg_get_constraintdef(oid) as def
    FROM pg_constraint
    WHERE contype = 'x' AND connamespace = 'public'::regnamespace
  `);

  const triggersRes = await db.query(`
    SELECT event_object_table AS table_name, trigger_name, action_timing, event_manipulation
    FROM information_schema.triggers
    WHERE trigger_schema = 'public'
    ORDER BY event_object_table, trigger_name
  `);

  return {
    exclusionConstraints: exclusionRes.rows.map((r) => ({ name: r.conname, definition: r.def })),
    activeTriggersCount: triggersRes.rowCount,
    triggers: triggersRes.rows.map((t) => ({
      table: t.table_name,
      name: t.trigger_name,
      timing: t.action_timing,
      event: t.event_manipulation,
    })),
  };
}

module.exports = {
  getOverview,
  listUsers,
  toggleUserStatus,
  listAdminEquipment,
  createEquipment,
  updateEquipment,
  deleteEquipment,
  listAllLoans,
  cancelMaintenance,
  getLabTables,
  getLabIndexes,
  getLabConstraints,
  getLabAuditLogs,
  explainQuery,
  getConcurrencyStatus,
};

