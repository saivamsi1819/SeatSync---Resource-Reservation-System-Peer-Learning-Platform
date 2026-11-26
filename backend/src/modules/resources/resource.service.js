const db = require('../../config/db');
const config = require('../../config/env');
const { AppError } = require('../../lib/errors');
const { logAudit } = require('../../services/auditService');
const { refundEventRegistrations } = require('../events/event.service');

const RESOURCE_COLUMNS = `
  resource_id, code, name, block_code, block_name, floor, kind, capacity,
  min_occupancy, description, is_active, data_verified, amenities, primary_image_id
`;

function toResource(row) {
  return {
    resourceId: Number(row.resource_id),
    code: row.code,
    name: row.name,
    blockCode: row.block_code,
    blockName: row.block_name,
    floor: row.floor,
    kind: row.kind,
    capacity: row.capacity,
    minOccupancy: row.min_occupancy,
    description: row.description,
    isActive: row.is_active,
    dataVerified: row.data_verified,
    amenities: row.amenities ?? [],
    hasImage: Boolean(row.primary_image_id),
    imageUrl: row.primary_image_id ? `/api/resources/${row.resource_id}/image` : null,
  };
}

async function listResources({
  kind,
  blockCode,
  minCapacity,
  search,
  includeInactive = false,
} = {}) {
  let sql = `SELECT ${RESOURCE_COLUMNS} FROM v_resource_catalogue WHERE 1 = 1`;
  const params = [];

  if (!includeInactive) sql += ' AND is_active = TRUE';

  if (kind) {
    params.push(kind);
    sql += ` AND kind::text = $${params.length}`;
  }
  if (blockCode) {
    params.push(blockCode);
    sql += ` AND block_code = $${params.length}`;
  }
  if (minCapacity) {
    params.push(minCapacity);
    sql += ` AND capacity >= $${params.length}`;
  }
  if (search) {
    params.push(`%${search.trim()}%`);
    sql += ` AND (name ILIKE $${params.length} OR code ILIKE $${params.length} OR description ILIKE $${params.length})`;
  }

  sql += ' ORDER BY block_name NULLS LAST, code ASC;';
  const result = await db.query(sql, params);
  return result.rows.map(toResource);
}

async function getResource(resourceId, { includeInactive = false } = {}) {
  const result = await db.query(
    `SELECT ${RESOURCE_COLUMNS}
       FROM v_resource_catalogue
      WHERE resource_id = $1
        ${includeInactive ? '' : 'AND is_active = TRUE'};`,
    [resourceId]
  );

  if (result.rowCount === 0) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found or is inactive.');
  }

  return toResource(result.rows[0]);
}

function istDayRange(dateString) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString || '')) {
    throw new AppError(400, 'INVALID_DATE', 'Date must be in YYYY-MM-DD format.');
  }

  const start = new Date(`${dateString}T00:00:00+05:30`);
  if (Number.isNaN(start.getTime())) {
    throw new AppError(400, 'INVALID_DATE', 'That date is not valid.');
  }
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

async function getSchedule(resourceId, dateString) {
  const resource = await getResource(resourceId);
  const { start, end } = istDayRange(dateString);

  const [reservations, maintenance] = await Promise.all([
    db.query(
      `SELECT start_time, end_time, status
         FROM reservations
        WHERE resource_id = $1
          AND status IN ('pending', 'confirmed')
          AND start_time < $3 AND end_time > $2
        ORDER BY start_time ASC;`,
      [resourceId, start, end]
    ),
    db.query(
      `SELECT start_time, end_time, reason
         FROM resource_maintenance
        WHERE resource_id = $1
          AND start_time < $3 AND end_time > $2
        ORDER BY start_time ASC;`,
      [resourceId, start, end]
    ),
  ]);

  return {
    resourceId: resource.resourceId,
    date: dateString,
    reservations: reservations.rows.map((row) => ({
      startTime: row.start_time,
      endTime: row.end_time,
      status: row.status,
    })),
    maintenance: maintenance.rows.map((row) => ({
      startTime: row.start_time,
      endTime: row.end_time,
      reason: row.reason,
    })),
  };
}

async function getPrimaryImage(resourceId) {
  const result = await db.query(
    `SELECT mime_type, image_data
       FROM resource_images
      WHERE resource_id = $1 AND is_primary
      LIMIT 1;`,
    [resourceId]
  );

  if (result.rowCount === 0) {
    throw new AppError(404, 'IMAGE_NOT_FOUND', 'No image has been uploaded for this resource.');
  }

  return result.rows[0];
}

function detectImageMime(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

async function saveImage(resourceId, buffer, declaredType, actorId) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError(400, 'IMAGE_REQUIRED', 'Send the image bytes with an image content type.');
  }
  if (buffer.length > config.MAX_IMAGE_BYTES) {
    throw new AppError(413, 'IMAGE_TOO_LARGE', 'Images must be 5 MB or smaller.');
  }

  const mimeType = detectImageMime(buffer);
  if (!mimeType) {
    throw new AppError(400, 'UNSUPPORTED_IMAGE', 'Only JPEG, PNG, and WebP images are accepted.');
  }
  if (declaredType && declaredType.split(';')[0] !== mimeType) {
    throw new AppError(400, 'MIME_MISMATCH', 'The file content does not match its declared type.');
  }

  const result = await db.withTransaction(async (client) => {
    await client.query(
      `SELECT resource_id FROM resources WHERE resource_id = $1 FOR UPDATE;`,
      [resourceId]
    );

    await client.query(
      `UPDATE resource_images SET is_primary = FALSE WHERE resource_id = $1 AND is_primary;`,
      [resourceId]
    );

    const inserted = await client.query(
      `INSERT INTO resource_images (resource_id, mime_type, image_data, alt_text, is_primary)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING image_id, byte_size;`,
      [resourceId, mimeType, buffer, `Photo of resource ${resourceId}`]
    );

    await logAudit(client, {
      actorId,
      entityType: 'resource',
      entityId: Number(resourceId),
      action: 'IMAGE_UPLOADED',
      details: { imageId: Number(inserted.rows[0].image_id), mimeType },
    });

    return inserted.rows[0];
  });

  return {
    imageId: Number(result.image_id),
    mimeType,
    byteSize: result.byte_size,
    imageUrl: `/api/resources/${resourceId}/image`,
  };
}

async function createResource(input, actorId) {
  const resourceId = await db.withTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO resources
         (code, name, block_code, floor, kind, capacity, min_occupancy, description, data_verified)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING resource_id;`,
      [
        input.code,
        input.name,
        input.blockCode || null,
        input.floor ?? null,
        input.kind,
        input.capacity,
        input.minOccupancy ?? 1,
        input.description ?? '',
        input.dataVerified ?? false,
      ]
    );

    if (input.amenityIds?.length) {
      await client.query(
        `INSERT INTO resource_amenities (resource_id, amenity_id)
         SELECT $1, unnest($2::bigint[]);`,
        [inserted.rows[0].resource_id, input.amenityIds]
      );
    }

    await logAudit(client, {
      actorId,
      entityType: 'resource',
      entityId: Number(inserted.rows[0].resource_id),
      action: 'CREATED',
      details: { code: input.code, name: input.name },
    });

    return Number(inserted.rows[0].resource_id);
  });

  return getResource(resourceId, { includeInactive: true });
}

async function updateResource(resourceId, input, actorId) {
  const allowed = {
    code: 'code',
    name: 'name',
    blockCode: 'block_code',
    floor: 'floor',
    kind: 'kind',
    capacity: 'capacity',
    minOccupancy: 'min_occupancy',
    description: 'description',
    isActive: 'is_active',
    dataVerified: 'data_verified',
  };

  const sets = [];
  const params = [];
  for (const [key, column] of Object.entries(allowed)) {
    if (input[key] !== undefined) {
      params.push(input[key] === '' ? null : input[key]);
      sets.push(`${column} = $${params.length}`);
    }
  }

  await db.withTransaction(async (client) => {
    const exists = await client.query(
      'SELECT resource_id FROM resources WHERE resource_id = $1 FOR UPDATE;',
      [resourceId]
    );
    if (exists.rowCount === 0) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found.');
    }

    if (sets.length > 0) {
      params.push(resourceId);
      await client.query(
        `UPDATE resources SET ${sets.join(', ')} WHERE resource_id = $${params.length};`,
        params
      );
    }

    if (input.amenityIds !== undefined) {
      await client.query('DELETE FROM resource_amenities WHERE resource_id = $1;', [resourceId]);
      if (input.amenityIds.length > 0) {
        await client.query(
          `INSERT INTO resource_amenities (resource_id, amenity_id)
           SELECT $1, unnest($2::bigint[]);`,
          [resourceId, input.amenityIds]
        );
      }
    }

    await logAudit(client, {
      actorId,
      entityType: 'resource',
      entityId: Number(resourceId),
      action: 'UPDATED',
      details: { fields: Object.keys(input) },
    });
  });

  return getResource(resourceId, { includeInactive: true });
}

async function listMaintenance() {
  const result = await db.query(
    `SELECT m.maintenance_id, m.resource_id, r.code AS resource_code, r.name AS resource_name,
            m.start_time, m.end_time, m.reason, m.created_at
       FROM resource_maintenance m
       JOIN resources r ON r.resource_id = m.resource_id
      ORDER BY m.start_time DESC;`
  );

  return result.rows.map((row) => ({
    maintenanceId: Number(row.maintenance_id),
    resourceId: Number(row.resource_id),
    resourceCode: row.resource_code,
    resourceName: row.resource_name,
    startTime: row.start_time,
    endTime: row.end_time,
    reason: row.reason,
    createdAt: row.created_at,
  }));
}

async function createMaintenance({ resourceId, startTime, endTime, reason }, actorId) {
  const start = new Date(startTime);
  const end = new Date(endTime);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    throw new AppError(400, 'INVALID_WINDOW', 'End time must be after start time.');
  }

  return db.withTransaction(async (client) => {
    const resource = await client.query(
      'SELECT resource_id, name FROM resources WHERE resource_id = $1 FOR UPDATE;',
      [resourceId]
    );
    if (resource.rowCount === 0) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found.');
    }
    const resourceName = resource.rows[0].name;

    // Find any pending or confirmed reservations overlapping this maintenance window
    const conflicts = await client.query(
      `SELECT reservation_id, user_id, start_time, end_time
         FROM reservations
        WHERE resource_id = $1
          AND status IN ('pending', 'confirmed')
          AND start_time < $3 AND end_time > $2
        ORDER BY start_time ASC
        FOR UPDATE;`,
      [resourceId, start, end]
    );

    // Automatically cancel all overlapping reservations
    for (const conf of conflicts.rows) {
      const cancelReason = `Cancelled due to scheduled maintenance: ${reason.trim()}`;
      await refundEventRegistrations(client, conf.reservation_id, cancelReason, actorId);
      await client.query(
        `UPDATE reservations
            SET status = 'cancelled',
                cancellation_reason = $2,
                cancelled_by = $3
          WHERE reservation_id = $1;`,
        [conf.reservation_id, cancelReason, actorId]
      );

      await logAudit(client, {
        actorId,
        entityType: 'reservation',
        entityId: Number(conf.reservation_id),
        action: 'CANCELLED',
        details: {
          reason: cancelReason,
          maintenanceWindow: { start: start.toISOString(), end: end.toISOString() },
          byAdmin: true,
          resourceName,
        },
      });

      if (conf.user_id) {
        await client.query(
          `INSERT INTO notifications (user_id, type, title, body)
           VALUES ($1, $2, $3, $4);`,
          [
            conf.user_id,
            'booking_cancelled',
            'Booking cancelled due to maintenance',
            `${resourceName} has scheduled maintenance from ${start.toISOString()} to ${end.toISOString()}. Reason: ${reason.trim()}`,
          ]
        );
      }
    }

    const inserted = await client.query(
      `INSERT INTO resource_maintenance (resource_id, start_time, end_time, reason, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING maintenance_id;`,
      [resourceId, start, end, reason, actorId]
    );

    await logAudit(client, {
      actorId,
      entityType: 'maintenance',
      entityId: Number(inserted.rows[0].maintenance_id),
      action: 'SCHEDULED',
      details: {
        resourceId: Number(resourceId),
        conflicts: conflicts.rowCount,
        cancelledBookings: conflicts.rowCount,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
      },
    });

    return {
      maintenanceId: Number(inserted.rows[0].maintenance_id),
      conflicts: conflicts.rows.length,
      cancelledBookings: conflicts.rows.length,
    };
  });
}

async function deleteResource(resourceId, actorId) {
  return db.withTransaction(async (client) => {
    const res = await client.query(
      'SELECT resource_id, code, name FROM resources WHERE resource_id = $1 FOR UPDATE;',
      [resourceId]
    );
    if (res.rowCount === 0) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found.');
    }
    const resource = res.rows[0];

    // Cancel any active or upcoming reservations for this resource
    const activeBookings = await client.query(
      `SELECT reservation_id, user_id FROM reservations
        WHERE resource_id = $1
          AND status IN ('pending', 'confirmed')
          AND end_time > NOW()
        FOR UPDATE;`,
      [resourceId]
    );

    for (const b of activeBookings.rows) {
      await client.query(
        `UPDATE reservations
            SET status = 'cancelled',
                cancellation_reason = 'Facility removed by administrator',
                cancelled_by = $2
          WHERE reservation_id = $1;`,
        [b.reservation_id, actorId]
      );

      if (b.user_id) {
        await client.query(
          `INSERT INTO notifications (user_id, type, title, body)
           VALUES ($1, $2, $3, $4);`,
          [
            b.user_id,
            'booking_cancelled',
            'Booking cancelled: Facility removed',
            `${resource.name} (${resource.code}) has been removed or decommissioned by the campus administrator.`,
          ]
        );
      }
    }

    // Clean up dependent child tables without foreign key cascades
    await client.query('DELETE FROM resource_maintenance WHERE resource_id = $1;', [resourceId]);
    await client.query('DELETE FROM resource_images WHERE resource_id = $1;', [resourceId]);
    await client.query('DELETE FROM resource_amenities WHERE resource_id = $1;', [resourceId]);

    // Check if there are past reservation records
    const reservationsCount = await client.query(
      'SELECT count(*)::int AS count FROM reservations WHERE resource_id = $1;',
      [resourceId]
    );

    if (reservationsCount.rows[0].count === 0) {
      // Safe to delete directly
      await client.query('DELETE FROM resources WHERE resource_id = $1;', [resourceId]);
    } else {
      // Attempt hard deletion of unreferenced reservations
      try {
        await client.query('DELETE FROM reservations WHERE resource_id = $1;', [resourceId]);
        await client.query('DELETE FROM resources WHERE resource_id = $1;', [resourceId]);
      } catch (err) {
        // If reservations are referenced by historic events/fees that have delete triggers,
        // safely decommission the resource so past financial audit history remains intact.
        await client.query(
          'UPDATE resources SET is_active = FALSE WHERE resource_id = $1;',
          [resourceId]
        );
      }
    }

    await logAudit(client, {
      actorId,
      entityType: 'resource',
      entityId: Number(resourceId),
      action: 'DELETED',
      details: { code: resource.code, name: resource.name },
    });

    return { resourceId: Number(resourceId), code: resource.code };
  });
}

module.exports = {
  listResources,
  getResource,
  getSchedule,
  getPrimaryImage,
  saveImage,
  createResource,
  updateResource,
  deleteResource,
  listMaintenance,
  createMaintenance,
};
