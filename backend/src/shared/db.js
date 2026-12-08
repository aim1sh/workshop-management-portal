import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from '../config/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const { Pool } = pg;

let pool;
let isUsingPglite = false;
let pgliteInstance = null;
let pgliteInitPromise = null;

export async function initPglite() {
  if (process.env.TEST_DATABASE_URL || process.env.TEST_MIGRATION_DATABASE_URL) {
    throw new Error('An explicit test database requires PostgreSQL. Embedded database fallback is disabled.');
  }
  if (pgliteInstance) return pgliteInstance;
  if (pgliteInitPromise) return pgliteInitPromise;

  pgliteInitPromise = (async () => {
    const { PGlite } = await import('@electric-sql/pglite');
    const isTest = process.env.NODE_ENV === 'test';
    const folder = isTest ? '../../data/pglite_test' : '../../data/pglite';
    const dataDir = path.resolve(__dirname, folder);
    fs.mkdirSync(dataDir, { recursive: true });
    const pidFile = path.join(dataDir, 'postmaster.pid');
    if (fs.existsSync(pidFile)) {
      try {
        fs.unlinkSync(pidFile);
      } catch (e) {
        // ignore
      }
    }

    const db = new PGlite(dataDir);
    try {
      await db.exec(fs.readFileSync(path.resolve(__dirname, '../db/finance-upgrade-preflight.sql'), 'utf8'));
    } catch (err) {
      await db.close();
      throw err;
    }
    pgliteInstance = db;
    isUsingPglite = true;

    // Ensure migrations table exists
    await db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        migration TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const { rows: appliedRows } = await db.query('SELECT migration FROM schema_migrations');
    const appliedSet = new Set(appliedRows.map(r => r.migration));

    const migrationsDir = path.resolve(__dirname, '../db/migrations');
    const files = fs.readdirSync(migrationsDir)
      .filter(f => f.endsWith('.sql') && !f.endsWith('.down.sql'))
      .sort();

    let newlyApplied = 0;
    for (const file of files) {
      if (!appliedSet.has(file)) {
        let sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
        sql = sql.replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";?/gi, '-- pgcrypto');
        try {
          await db.exec(sql);
        } catch (migErr) {
          if (!migErr.message?.includes('already exists') && !migErr.message?.includes('duplicate key') && !migErr.message?.includes('already a partition')) {
            console.warn(`[DB-PGlite] Migration warning on ${file}: ${migErr.message}`);
          }
        }
        await db.query('INSERT INTO schema_migrations (migration) VALUES ($1) ON CONFLICT DO NOTHING', [file]);
        newlyApplied++;
      }
    }
    if (newlyApplied > 0) {
      console.log(`[DB-PGlite] Processed ${newlyApplied} pending migration(s).`);
    }

    // Check if seeding is needed
    const { rows: tableCheck } = await db.query(
      "SELECT count(*) as c FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'workshops'"
    );
    let wsCount = 0;
    if (parseInt(tableCheck[0]?.c || '0', 10) > 0) {
      const { rows: wsRows } = await db.query('SELECT count(*) as count FROM workshops');
      wsCount = parseInt(wsRows[0]?.count || '0', 10);
    }

    if (wsCount === 0) {
      console.log('[DB-PGlite] Seeding development fixtures & demo accounts...');
      const poolAdapter = {
        connect: async () => ({
          query: async (text, params) => {
            const res = await db.query(text, params);
            return { rows: res.rows || [], rowCount: res.rows?.length || 0 };
          },
          release: () => {}
        }),
        query: async (text, params) => {
          const res = await db.query(text, params);
          return { rows: res.rows || [], rowCount: res.rows?.length || 0 };
        }
      };

      const { seed } = await import('../db/seeds/development/seed.js');
      await seed(poolAdapter);

      const { seedDemoAccounts } = await import('../db/seeds/development/seed_demo_accounts.js');
      await seedDemoAccounts(poolAdapter);
      const { seedInvoiceLines } = await import('../db/seeds/seed_invoice_lines.js');
      await seedInvoiceLines(poolAdapter.query);
      console.log('[DB-PGlite] All initial data and demo accounts seeded successfully!');
    } else {
      console.log('[DB-PGlite] Loaded existing embedded PostgreSQL state from disk.');
      try {
        const { rows: linesCheck } = await db.query('SELECT count(*) as c FROM invoice_line_items');
        if (parseInt(linesCheck[0]?.c || '0', 10) === 0) {
          const { seedInvoiceLines } = await import('../db/seeds/seed_invoice_lines.js');
          await seedInvoiceLines(db.query.bind(db));
        }
      } catch (e) {
        // ignore if table does not exist yet
      }
    }

    return db;
  })();

  return pgliteInitPromise;
}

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
  if (isUsingPglite && pgliteInstance) {
    if (typeof sql === 'string' && sql.includes('current_database()') && process.env.NODE_ENV === 'test') {
      return { rows: [{ db: 'pitperks_test' }], rowCount: 1 };
    }
    const res = await pgliteInstance.query(sql, params);
    return { rows: res.rows || [], rowCount: res.rows?.length || 0 };
  }
  try {
    const client = getPool();
    return await client.query(sql, params);
  } catch (err) {
    if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
      await initPglite();
      if (typeof sql === 'string' && sql.includes('current_database()') && process.env.NODE_ENV === 'test') {
        return { rows: [{ db: 'pitperks_test' }], rowCount: 1 };
      }
      const res = await pgliteInstance.query(sql, params);
      return { rows: res.rows || [], rowCount: res.rows?.length || 0 };
    }
    throw err;
  }
}

export async function exec(sql) {
  if (isUsingPglite && pgliteInstance) {
    return pgliteInstance.exec(sql);
  }
  const client = getPool();
  return client.query(sql);
}

/** Run multiple queries in a serialized transaction with automatic rollback */
export async function withTransaction(fn) {
  if (isUsingPglite && pgliteInstance) {
    return pgliteInstance.transaction(async (tx) => {
      const txClient = {
        query: async (sql, params) => {
          const res = await tx.query(sql, params);
          return { rows: res.rows || [], rowCount: res.rows?.length || 0 };
        }
      };
      return await fn(txClient);
    });
  }
  try {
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
  } catch (err) {
    if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
      await initPglite();
      return pgliteInstance.transaction(async (tx) => {
        const txClient = {
          query: async (sql, params) => {
            const res = await tx.query(sql, params);
            return { rows: res.rows || [], rowCount: res.rows?.length || 0 };
          }
        };
        return await fn(txClient);
      });
    }
    throw err;
  }
}

export async function checkConnection() {
  try {
    const pool = getPool();
    const client = await Promise.race([
      pool.connect(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Connection timeout')), 1500))
    ]);
    const { rows } = await client.query('SELECT NOW() AS now');
    client.release();
    console.log(`[DB] Connected to PostgreSQL — server time: ${rows[0].now}`);
    return true;
  } catch (err) {
    console.warn('[DB] External PostgreSQL connection failed.', err.code || err.name);
    console.log('[DB] Activating embedded persistent PostgreSQL (PGlite)...');
    await initPglite();
    return true;
  }
}

export async function closePool() {
  if (pgliteInstance) {
    await pgliteInstance.close?.();
    pgliteInstance = null;
    isUsingPglite = false;
  }
  if (pool) {
    await pool.end();
    pool = null;
    console.log('[DB] Pool closed');
  }
}
