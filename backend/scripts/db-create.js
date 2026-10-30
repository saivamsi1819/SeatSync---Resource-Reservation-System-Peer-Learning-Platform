/**
 * Creates the target database if it does not exist.
 * Connects to the maintenance database ("postgres") with the same credentials.
 *
 *   node scripts/db-create.js
 */
const { Client } = require('pg');
const config = require('../src/config/env');

const DB_NAME_PATTERN = /^[a-z_][a-z0-9_]{0,62}$/;

async function run() {
  const name = config.DB_NAME;

  if (!DB_NAME_PATTERN.test(name)) {
    throw new Error(
      `Unsafe database name "${name}". Use only lowercase letters, digits, and underscores.`
    );
  }

  const client = new Client({
    host: config.DB_HOST,
    port: config.DB_PORT,
    user: config.DB_USER,
    password: config.DB_PASSWORD,
    database: 'postgres',
  });

  try {
    await client.connect();
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1;', [name]);

    if (exists.rowCount > 0) {
      console.log(`Database "${name}" already exists.`);
      return;
    }

    // Identifiers cannot be parameterized; the pattern above makes this safe.
    await client.query(`CREATE DATABASE "${name}";`);
    console.log(`Created database "${name}".`);
  } finally {
    await client.end();
  }
}

run().catch((err) => {
  console.error(`\nCould not create database: ${err.message}`);
  process.exit(1);
});
