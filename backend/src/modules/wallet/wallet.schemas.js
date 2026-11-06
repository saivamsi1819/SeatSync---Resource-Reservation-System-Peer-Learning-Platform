const { z } = require('zod');

const setPinSchema = z.object({
  pin: z
    .string({ required_error: 'PIN is required' })
    .regex(/^\d{4}$/, 'Transaction PIN must be exactly 4 numeric digits.'),
});

const topUpSchema = z.object({
  amountPaise: z.coerce
    .number()
    .int('Amount must be an integer in paise')
    .min(100, 'Minimum top-up is ₹1.00 (100 paise)')
    .max(10000000, 'Maximum top-up is ₹100,000.00'),
});

const paySchema = z.object({
  pin: z
    .string({ required_error: 'PIN is required' })
    .regex(/^\d{4}$/, 'Transaction PIN must be exactly 4 numeric digits.'),
});

const payEventSchema = z.object({
  registrationId: z.coerce.number().int().positive('Registration ID must be positive'),
  pin: z
    .string({ required_error: 'PIN is required' })
    .regex(/^\d{4}$/, 'Transaction PIN must be exactly 4 numeric digits.'),
});

module.exports = {
  setPinSchema,
  topUpSchema,
  paySchema,
  payEventSchema,
};

