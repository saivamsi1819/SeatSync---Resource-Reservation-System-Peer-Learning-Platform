/**
 * Creates the single administrator account.
 *
 * Required environment variables (backend/.env or process env):
 *   ADMIN_EMAIL      e.g. admin@iiitk.ac.in
 *   ADMIN_PASSWORD   minimum 10 characters
 *   ADMIN_NAME       optional, defaults to "Campus Administrator"
 *
 * The command is idempotent: re-running updates that admin's password.
 * It refuses to create a second admin.
 */
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const config = require('../src/config/env');

async function run() {
  const email = (process.env.ADMIN_EMAIL || 'admin@iiitk.ac.in').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = (process.env.ADMIN_NAME || 'Campus Administrator').trim();

  if (!password) {
    throw new Error('ADMIN_PASSWORD is required (set it in backend/.env).');
  }
  if (password.length < 10) {
    throw new Error('ADMIN_PASSWORD must be at least 10 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`ADMIN_EMAIL is not a valid email address: ${email}`);
  }

  const nameParts = name.split(/\s+/).filter(Boolean);
  if (nameParts.length < 2) {
    throw new Error('ADMIN_NAME must contain at least a first and last name.');
  }
  const firstName = nameParts[0];
  const lastName = nameParts[nameParts.length - 1];
  const middleName = nameParts.slice(1, -1).join(' ') || null;
  const fullName = [firstName, middleName, lastName].filter(Boolean).join(' ');

  const pool = new Pool({
    host: config.DB_HOST,
    port: config.DB_PORT,
    user: config.DB_USER,
    password: config.DB_PASSWORD,
    database: config.DB_NAME,
    max: 1,
  });

  let client;
  try {
    client = await pool.connect();
    const passwordHash = await bcrypt.hash(password, 12);

    const existing = await client.query('SELECT user_id, email FROM users WHERE role = $1;', ['admin']);

    if (existing.rowCount > 1) {
      throw new Error('More than one admin row exists. Resolve the data manually before continuing.');
    }

    if (existing.rowCount === 1) {
      if (existing.rows[0].email !== email) {
        throw new Error(
          `An admin already exists with ${existing.rows[0].email}. ` +
            'Only one admin is allowed; remove the old account first.'
        );
      }

      await client.query(
        `UPDATE users
            SET password_hash = $1, full_name = $2,
                first_name = $3, middle_name = $4, last_name = $5,
                is_active = TRUE, updated_at = NOW()
          WHERE user_id = $6;`,
        [passwordHash, fullName, firstName, middleName, lastName, existing.rows[0].user_id]
      );
      await client.query('DELETE FROM user_sessions WHERE user_id = $1;', [existing.rows[0].user_id]);
      console.log(`Updated admin account ${email} (all sessions revoked).`);
      return;
    }

    const inserted = await client.query(
      `INSERT INTO users
         (full_name, first_name, middle_name, last_name, email, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, 'admin', TRUE)
       RETURNING user_id, email;`,
      [fullName, firstName, middleName, lastName, email, passwordHash]
    );

    await client.query(
      `INSERT INTO audit_logs (actor_id, entity_type, entity_id, action, details)
       VALUES ($1, 'user', $1, 'ADMIN_CREATED', $2::jsonb);`,
      [inserted.rows[0].user_id, JSON.stringify({ email })]
    );

    console.log(`Created admin ${email} (user_id ${inserted.rows[0].user_id}).`);
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error(`\nAdmin creation failed: ${err.message}`);
  process.exit(1);
});
