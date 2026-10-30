const { Pool } = require('pg');
const config = require('./env');

const pool = new Pool({
  host: config.DB_HOST,
  port: config.DB_PORT,
  user: config.DB_USER,
  password: config.DB_PASSWORD,
  database: config.DB_NAME,
  max: config.DB_POOL_MAX,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  application_name: 'seatsync-api',
});

pool.on('error', (err) => {
  console.error('[db] idle client error:', err.message);
});

const RETRYABLE = new Set(['40001', '40P01']);

async function query(text, params = []) {
  const started = Date.now();
  try {
    const result = await pool.query(text, params);
    if (config.NODE_ENV === 'development') {
      console.log(`[sql] ${Date.now() - started}ms ${text.replace(/\s+/g, ' ').trim().slice(0, 160)}`);
    }
    return result;
  } catch (err) {
    console.error(`[sql] failed (${err.code || 'unknown'}): ${err.message}`);
    throw err;
  }
}

/**
 * Runs fn inside BEGIN/COMMIT, rolling back on any error. Retries a bounded
 * number of times on serialization failure (40001) and deadlock (40P01).
 */
async function withTransaction(fn, { retries = 2 } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackErr) {
        console.error('[db] rollback failed:', rollbackErr.message);
      }

      if (RETRYABLE.has(err.code) && attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)));
        continue;
      }
      throw err;
    } finally {
      client.release();
    }
  }
}

/**
 * Test database connectivity and schema prerequisites.
 */
async function testConnection() {
  try {
    const result = await pool.query(`
      SELECT current_database() AS database,
             NOW() AS server_time,
             (SELECT count(*)::int FROM pg_extension WHERE extname = 'btree_gist') AS gist
    `);
    return {
      connected: true,
      database: result.rows[0].database,
      serverTime: result.rows[0].server_time,
      btreeGist: result.rows[0].gist === 1,
    };
  } catch (err) {
    return { connected: false, error: err.message };
  }
}

async function close() {
  await pool.end();
}

module.exports = { pool, query, withTransaction, testConnection, close };
