const { z } = require('zod');

const code = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(
    z
      .string()
      .min(3, 'Resource code is too short.')
      .max(24, 'Resource code is too long.')
      .regex(/^[A-Z0-9-]+$/, 'Use uppercase letters, digits, and hyphens only.')
  );

const resourceKind = z.enum(['classroom', 'lab', 'seminar_hall', 'workshop']);

const createResourceSchema = z
  .object({
    code,
    name: z.string().trim().min(2, 'Name is too short.').max(140, 'Name is too long.'),
    blockCode: z.string().trim().max(4).optional().nullable(),
    floor: z.coerce.number().int().min(-2).max(20).optional().nullable(),
    kind: resourceKind,
    capacity: z.coerce.number().int().positive('Capacity must be positive.').max(2000),
    minOccupancy: z.coerce.number().int().min(1).max(2000).optional().default(1),
    description: z.string().trim().max(2000).optional().default(''),
    amenityIds: z.array(z.coerce.number().int().positive()).max(20).optional().default([]),
    dataVerified: z.boolean().optional().default(false),
  })
  .strict()
  .refine((value) => value.minOccupancy <= value.capacity, {
    message: 'Minimum occupancy cannot exceed capacity.',
    path: ['minOccupancy'],
  });

const updateResourceSchema = z
  .object({
    code: code.optional(),
    name: z.string().trim().min(2).max(140).optional(),
    blockCode: z.string().trim().max(4).nullable().optional(),
    floor: z.coerce.number().int().min(-2).max(20).nullable().optional(),
    kind: resourceKind.optional(),
    capacity: z.coerce.number().int().positive().max(2000).optional(),
    minOccupancy: z.coerce.number().int().min(1).max(2000).optional(),
    description: z.string().trim().max(2000).optional(),
    amenityIds: z.array(z.coerce.number().int().positive()).max(20).optional(),
    isActive: z.boolean().optional(),
    dataVerified: z.boolean().optional(),
  })
  .strict();

const maintenanceSchema = z
  .object({
    resourceId: z.coerce.number().int().positive(),
    startTime: z.string().min(10, 'Start time is required.'),
    endTime: z.string().min(10, 'End time is required.'),
    reason: z.string().trim().min(5, 'Describe the maintenance reason.').max(500),
  })
  .strict();

module.exports = { createResourceSchema, updateResourceSchema, maintenanceSchema };
