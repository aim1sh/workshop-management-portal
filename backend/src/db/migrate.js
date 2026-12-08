/**
 * Simple migration runner — applies SQL files in order using schema_migrations table.
 * Run: node src/db/migrate.js [up|down|status|reset]
 * reset only works in NODE_ENV=development or test.
 */
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import { config } from '../config/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = join(__dirname, 'migrations');

function getMigrationPool() {
  const dbUrl = config.database.migrationUrl || config.database.url;
  return new pg.Pool({ connectionString: dbUrl });
}

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      migration TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

async function getApplied(client) {
  const { rows } = await client.query('SELECT migration FROM schema_migrations ORDER BY migration');
  return new Set(rows.map(r => r.migration));
}

function assertSafeDatabase(operation = 'migration') {
  const env = process.env.NODE_ENV || 'development';
  if (env === 'test') {
    const dbUrl = config.database.migrationUrl || config.database.url;
    let dbName = '';
    try {
      dbName = new URL(dbUrl).pathname.replace(/^\//, '').toLowerCase();
    } catch {
      // Ignored
    }
    if (!dbName.includes('test') && !process.env.ALLOW_UNSAFE_TEST_DB) {
      throw new Error(
        `[PitPerks Security Error] Refusing to run ${operation} against non-test database '${dbName}' in test mode.`
      );
    }
  }
}

async function runUp() {
  assertSafeDatabase('migrations');
  const pool = getMigrationPool();
  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
      console.log('[migrate] Using embedded PGlite for migrations.');
      const { initPglite } = await import('../shared/db.js');
      await initPglite();
      return;
    }
    throw err;
  }
  try {
    await client.query(readFileSync(join(__dirname, 'finance-upgrade-preflight.sql'), 'utf8'));
    await ensureMigrationsTable(client);
    const applied = await getApplied(client);

    const files = readdirSync(MIGRATIONS_DIR)
      .filter(f => f.endsWith('.sql') && !f.includes('.down.'))
      .sort();

    let ran = 0;
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
      console.log(`[migrate] Applying ${file}...`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (migration) VALUES ($1)',
          [file]
        );
        await client.query('COMMIT');
        console.log(`[migrate] ✓ ${file}`);
        ran++;
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`[migrate] ✗ ${file}: ${err.message}`);
        throw err;
      }
    }

    if (ran === 0) {
      console.log('[migrate] Database is up to date.');
    } else {
      console.log(`[migrate] Applied ${ran} migration(s).`);
    }
    return ran;
  } finally {
    client.release();
    await pool.end();
  }
}

async function runStatus() {
  assertSafeDatabase('status check');
  const pool = getMigrationPool();
  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
      console.log('[migrate] Using embedded PGlite for migrations.');
      const { initPglite } = await import('../shared/db.js');
      await initPglite();
      return;
    }
    throw err;
  }
  try {
    await ensureMigrationsTable(client);
    const applied = await getApplied(client);
    const files = readdirSync(MIGRATIONS_DIR)
      .filter(f => f.endsWith('.sql') && !f.includes('.down.'))
      .sort();

    for (const file of files) {
      console.log(`${applied.has(file) ? '✓' : '○'} ${file}`);
    }
    return files.map(file => ({ file, applied: applied.has(file) }));
  } finally {
    client.release();
    await pool.end();
  }
}

async function runDown(steps = 1) {
  assertSafeDatabase('rollback');
  const pool = getMigrationPool();
  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
      console.log('[migrate] Using embedded PGlite for migrations.');
      const { initPglite } = await import('../shared/db.js');
      await initPglite();
      return;
    }
    throw err;
  }
  try {
    await ensureMigrationsTable(client);
    const { rows } = await client.query('SELECT migration FROM schema_migrations ORDER BY migration DESC');
    if (rows.length === 0) {
      console.log('[migrate] No applied migrations to roll back.');
      return 0;
    }
    const toRollback = rows.slice(0, Number(steps) || 1);
    let rolledBack = 0;
    for (const { migration } of toRollback) {
      const downFile = migration.replace('.sql', '.down.sql');
      const downPath = join(MIGRATIONS_DIR, downFile);
      if (!existsSync(downPath)) {
        console.error(`[migrate] Cannot roll back ${migration}: ${downFile} not found.`);
        break;
      }
      console.log(`[migrate] Reverting ${migration}...`);
      const sql = readFileSync(downPath, 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('DELETE FROM schema_migrations WHERE migration = $1', [migration]);
        await client.query('COMMIT');
        console.log(`[migrate] ✓ Reverted ${migration}`);
        rolledBack++;
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`[migrate] ✗ Reverting ${migration} failed: ${err.message}`);
        throw err;
      }
    }
    console.log(`[migrate] Successfully rolled back ${rolledBack} migration(s).`);
    return rolledBack;
  } finally {
    client.release();
    await pool.end();
  }
}

async function runReset() {
  const env = process.env.NODE_ENV || 'development';
  if (!['development', 'test'].includes(env)) {
    console.error('[migrate] reset is only allowed in development/test environments!');
    process.exit(1);
  }
  assertSafeDatabase('reset');

  console.warn('[migrate] WARNING: Dropping and recreating schema...');
  const pool = getMigrationPool();
  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    if (err.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED')) {
      console.log('[migrate] Using embedded PGlite for migrations.');
      const { initPglite } = await import('../shared/db.js');
      await initPglite();
      return;
    }
    throw err;
  }
  try {
    await client.query('DROP SCHEMA public CASCADE');
    await client.query('CREATE SCHEMA public');
    console.log('[migrate] Schema reset. Run "up" to apply migrations.');
  } finally {
    client.release();
    await pool.end();
  }
}

export { runUp, runDown, runStatus, runReset };

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectRun) {
  const command = process.argv[2] || 'up';
  if (command === 'up') runUp().catch(e => { console.error(e); process.exit(1); });
  else if (command === 'down') runDown(process.argv[3] || 1).catch(e => { console.error(e); process.exit(1); });
  else if (command === 'status') runStatus().catch(e => { console.error(e); process.exit(1); });
  else if (command === 'reset') runReset().catch(e => { console.error(e); process.exit(1); });
  else { console.error(`Unknown command: ${command}`); process.exit(1); }
}
