const { z } = require('zod');

const createEquipmentSchema = z.object({
  name: z.string().trim().min(3).max(100),
  category: z.string().trim().min(3).max(80),
  description: z.string().trim().min(10).max(1000),
  totalQuantity: z.coerce.number().int().min(1).max(1000),
}).strict();

const updateEquipmentSchema = z.object({
  name: z.string().trim().min(3).max(100).optional(),
  category: z.string().trim().min(3).max(80).optional(),
  description: z.string().trim().min(10).max(1000).optional(),
  totalQuantity: z.coerce.number().int().min(1).max(1000).optional(),
  isActive: z.boolean().optional(),
}).strict();

const toggleUserStatusSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().min(5).max(300).optional(),
}).strict();

const explainQuerySchema = z.object({
  query: z.string().trim().min(10).max(2000),
}).strict();

module.exports = {
  createEquipmentSchema,
  updateEquipmentSchema,
  toggleUserStatusSchema,
  explainQuerySchema,
};

