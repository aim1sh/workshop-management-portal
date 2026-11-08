import pg from 'pg';
import { config } from '../config/index.js';

const { Pool } = pg;

let pool;

export function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: config.database.url,
      min: config.database.pool.min,
      max: config.database.pool.max,
      statement_timeout: config.database.statementTimeout,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });

    pool.on('error', (err) => {
      console.error('[DB] Unexpected pool error', err.message);
    });
  }
  return pool;
}

export async function query(sql, params = []) {
  const client = getPool();
  return client.query(sql, params);
}

/** Run multiple queries in a serialized transaction with automatic rollback */
export async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function checkConnection() {
  try {
    const { rows } = await query('SELECT NOW() AS now');
    console.log(`[DB] Connected — server time: ${rows[0].now}`);
    return true;
  } catch (err) {
    console.error('[DB] Connection failed:', err.message);
    return false;
  }
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
    console.log('[DB] Pool closed');
  }
}
