const path = require('path');
const dotenv = require('dotenv');
const { z } = require('zod');

// All business rules use IST. Setting this early keeps Date/Intl consistent.
process.env.TZ = process.env.TZ || 'Asia/Kolkata';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().max(65535).default(5000),
  TZ: z.string().default('Asia/Kolkata'),

  DB_HOST: z.string().min(1).default('localhost'),
  DB_PORT: z.coerce.number().int().positive().default(5432),
  DB_USER: z.string().min(1).default('postgres'),
  DB_PASSWORD: z.string().default('postgres'),
  DB_NAME: z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/).default('seatsync_db'),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(20),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(120).default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),

  CORS_ORIGIN: z.string().optional().default(''),
  MAX_IMAGE_BYTES: z.coerce.number().int().positive().default(5242880),

  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().optional(),
  ADMIN_NAME: z.string().optional(),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  console.error('Copy backend/.env.example or run: npm run env:init');
  process.exit(1);
}

module.exports = Object.freeze(parsed.data);
