const { z } = require('zod');

const loanSchema = z
  .object({
    equipmentId: z.coerce.number().int().positive(),
    quantity: z.coerce.number().int().min(1).max(50),
    purpose: z.string().trim().min(2, 'Purpose must be at least 2 characters').max(1000),
    dueAt: z.string().min(1, 'A return due date is required'),
  })
  .strict();

module.exports = { loanSchema };
