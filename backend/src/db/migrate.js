/**
 * Simple migration runner — applies SQL files in order using schema_migrations table.
 * Run: node src/db/migrate.js [up|status|reset]
 * reset only works in NODE_ENV=development or test.
 */
import { readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import 'dotenv/config';

const __dirname = dirname(fileURLToPath(import.meta.url));

const MIGRATIONS_DIR = join(__dirname, 'migrations');
const DB_URL = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL ||
  'postgresql://postgres:postgres@localhost:5432/pitperks_dev';

const pool = new pg.Pool({ connectionString: DB_URL });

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

async function runUp() {
  const client = await pool.connect();
  try {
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
  } finally {
    client.release();
    await pool.end();
  }
}

async function runStatus() {
  const client = await pool.connect();
  try {
    await ensureMigrationsTable(client);
    const applied = await getApplied(client);
    const files = readdirSync(MIGRATIONS_DIR)
      .filter(f => f.endsWith('.sql') && !f.includes('.down.'))
      .sort();

    for (const file of files) {
      console.log(`${applied.has(file) ? '✓' : '○'} ${file}`);
    }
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
  console.warn('[migrate] WARNING: Dropping and recreating schema...');
  const client = await pool.connect();
  try {
    await client.query('DROP SCHEMA public CASCADE');
    await client.query('CREATE SCHEMA public');
    console.log('[migrate] Schema reset. Run "up" to apply migrations.');
  } finally {
    client.release();
    await pool.end();
  }
}

const command = process.argv[2] || 'up';
if (command === 'up') runUp().catch(e => { console.error(e); process.exit(1); });
else if (command === 'status') runStatus().catch(e => { console.error(e); process.exit(1); });
else if (command === 'reset') runReset().catch(e => { console.error(e); process.exit(1); });
else { console.error(`Unknown command: ${command}`); process.exit(1); }
