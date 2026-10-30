/**
 * Idempotent reference-data seeder.
 * Applies every database/seeds/*.sql file in order, each in a transaction.
 */
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const config = require('../src/config/env');

const SEEDS_DIR = path.resolve(__dirname, '../../database/seeds');

async function run() {
  if (!fs.existsSync(SEEDS_DIR)) throw new Error(`Seeds directory not found: ${SEEDS_DIR}`);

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
    console.log(`Seeding ${config.DB_HOST}:${config.DB_PORT}/${config.DB_NAME}`);

    const files = fs
      .readdirSync(SEEDS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const sql = fs.readFileSync(path.join(SEEDS_DIR, file), 'utf8');
      process.stdout.write(`  seed  ${file} ... `);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('COMMIT');
        console.log('ok');
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Seed "${file}" failed: ${err.message}`);
      }
    }

    const counts = await client.query(`
      SELECT
        (SELECT count(*) FROM blocks)::int       AS blocks,
        (SELECT count(*) FROM amenities)::int    AS amenities,
        (SELECT count(*) FROM resources)::int    AS resources,
        (SELECT count(*) FROM equipment)::int    AS equipment,
        (SELECT count(*) FROM skills)::int       AS skills,
        (SELECT count(*) FROM users)::int        AS users;
    `);
    console.log('Counts:', counts.rows[0]);
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error(`\nSeed failed: ${err.message}`);
  process.exit(1);
});
