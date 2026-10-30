/**
 * Forward-only SQL migration runner.
 *
 *   node scripts/migrate.js            apply pending migrations
 *   node scripts/migrate.js --reset    DROP SCHEMA public, then re-apply all
 *   node scripts/migrate.js --status   list applied / pending migrations
 *
 * Each migration runs inside its own transaction. The runner records a SHA-256
 * checksum so an already-applied file can never be silently edited.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool } = require('pg');
const config = require('../src/config/env');

const MIGRATIONS_DIR = path.resolve(__dirname, '../../database/migrations');

function checksum(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   TEXT PRIMARY KEY,
      checksum   TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function resetSchema(client) {
  console.log('Dropping schema public (destructive)...');
  await client.query('DROP SCHEMA IF EXISTS public CASCADE;');
  await client.query('CREATE SCHEMA public;');
  await client.query('GRANT ALL ON SCHEMA public TO public;');
}

async function run() {
  const args = process.argv.slice(2);
  const reset = args.includes('--reset');
  const statusOnly = args.includes('--status');

  if (!fs.existsSync(MIGRATIONS_DIR)) {
    throw new Error(`Migrations directory not found: ${MIGRATIONS_DIR}`);
  }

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
    console.log(`Connected: ${config.DB_USER}@${config.DB_HOST}:${config.DB_PORT}/${config.DB_NAME}`);

    if (reset) {
      if (statusOnly) throw new Error('Use either --reset or --status, not both.');
      await resetSchema(client);
    }

    await ensureMigrationsTable(client);

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const appliedRes = await client.query('SELECT filename, checksum FROM schema_migrations;');
    const applied = new Map(appliedRes.rows.map((r) => [r.filename, r.checksum]));

    if (statusOnly) {
      for (const file of files) {
        const state = applied.has(file) ? 'applied' : 'pending';
        console.log(`  [${state}] ${file}`);
      }
      return;
    }

    let count = 0;
    for (const file of files) {
      const fullPath = path.join(MIGRATIONS_DIR, file);
      const sql = fs.readFileSync(fullPath, 'utf8');
      const hash = checksum(sql);

      if (applied.has(file)) {
        if (applied.get(file) !== hash) {
          throw new Error(
            `Migration "${file}" was modified after being applied. ` +
              'Migrations are forward-only: create a new file instead.'
          );
        }
        console.log(`  skip  ${file}`);
        continue;
      }

      console.log(`  apply ${file}`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2);',
          [file, hash]
        );
        await client.query('COMMIT');
        count += 1;
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration "${file}" failed: ${err.message}`);
      }
    }

    console.log(count === 0 ? 'Database is up to date.' : `Applied ${count} migration(s).`);
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error(`\nMigration failed: ${err.message}`);
  if (err.code === 'ECONNREFUSED') {
    console.error('PostgreSQL is not reachable. Start it with: docker compose up -d');
  }
  if (err.code === '3D000') {
    console.error('Database does not exist. Run: npm run db:create');
  }
  process.exit(1);
});
