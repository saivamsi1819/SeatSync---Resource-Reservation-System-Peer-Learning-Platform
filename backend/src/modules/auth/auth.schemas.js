const { z } = require('zod');

const rollNumber = z
  .string()
  .transform((value) => value.trim().toLowerCase())
  .refine(
    (value) => /^[125][0-9]{2}(cs|ec|me|ad)[0-9]{4}$/.test(value),
    'Enter a valid IIITDM roll number, for example 124cs0024.'
  );

const registerSchema = z
  .object({
    firstName: z.string().trim().min(1, 'First name is required.').max(60, 'First name is too long.'),
    middleName: z
      .string()
      .trim()
      .max(60, 'Middle name is too long.')
      .optional()
      .transform((value) => value || null),
    lastName: z.string().trim().min(1, 'Last name is required.').max(60, 'Last name is too long.'),
    rollNumber,
    password: z
      .string()
      .min(10, 'Password must be at least 10 characters.')
      .max(72, 'Password must be at most 72 characters.'),
  })
  .strict();

const loginSchema = z
  .object({
    identifier: z.string().trim().min(3, 'Enter your email or roll number.').max(255),
    password: z.string().min(1, 'Password is required.').max(72),
  })
  .strict();

module.exports = { registerSchema, loginSchema };
