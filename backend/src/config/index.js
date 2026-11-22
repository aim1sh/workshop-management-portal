import dotenv from 'dotenv';
import { existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const backendRoot = resolve(__dirname, '../..');

// 0. Capture initial environment variables passed explicitly via CLI / shell
const initialEnv = { ...process.env };

// 1. Load base .env
const baseEnvPath = resolve(backendRoot, '.env');
if (existsSync(baseEnvPath)) {
  dotenv.config({ path: baseEnvPath });
} else {
  dotenv.config();
}

// 2. In test environment, overlay with .env.test if present
const nodeEnv = (initialEnv.NODE_ENV || process.env.NODE_ENV || 'development').trim();
const isTest = nodeEnv === 'test';
if (isTest) {
  const testEnvPath = resolve(backendRoot, '.env.test');
  if (existsSync(testEnvPath)) {
    dotenv.config({ path: testEnvPath, override: true });
  }
}

// 3. Re-apply variables explicitly passed in initial shell environment
for (const [key, val] of Object.entries(initialEnv)) {
  if (val !== undefined) {
    process.env[key] = val;
  }
}

function resolveDatabaseConfig() {
  if (isTest) {
    const rawTestUrl = (process.env.TEST_DATABASE_URL || (process.env.DATABASE_URL?.includes('test') ? process.env.DATABASE_URL : '')).trim();

    if (!rawTestUrl) {
      throw new Error(
        '[PitPerks Security Error] Explicit test database configuration is required in test mode. ' +
        'Refusing to fall back to the development database. Please set TEST_DATABASE_URL targeting a test database (e.g. pitperks_test).'
      );
    }

    let dbName = '';
    try {
      const parsed = new URL(rawTestUrl);
      dbName = parsed.pathname.replace(/^\//, '').toLowerCase();
    } catch {
      throw new Error(`[PitPerks Security Error] Malformed test database URL: ${rawTestUrl}`);
    }

    // Safety guard: test database name MUST contain 'test'
    if (!dbName.includes('test') && !process.env.ALLOW_UNSAFE_TEST_DB) {
      throw new Error(
        `[PitPerks Security Error] Refusing to run in test mode against non-test database '${dbName}'. ` +
        `Test database name must contain 'test' (e.g. pitperks_test).`
      );
    }

    const explicitTestTarget = initialEnv.TEST_DATABASE_URL || initialEnv.DATABASE_URL?.includes('test');
    const migrationUrl = explicitTestTarget && !initialEnv.TEST_MIGRATION_DATABASE_URL
      ? rawTestUrl
      : (process.env.TEST_MIGRATION_DATABASE_URL || rawTestUrl).trim();
    return {
      url: rawTestUrl,
      migrationUrl,
      dbName,
    };
  }

  // Development / Production
  const devUrl = (process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/pitperks_dev').trim();
  const migrationUrl = (initialEnv.DATABASE_URL && !initialEnv.MIGRATION_DATABASE_URL)
    ? devUrl
    : (process.env.MIGRATION_DATABASE_URL || devUrl).trim();
  let dbName = 'pitperks_dev';
  try {
    dbName = new URL(devUrl).pathname.replace(/^\//, '');
  } catch {
    // Keep fallback
  }

  return {
    url: devUrl,
    migrationUrl,
    dbName,
  };
}

const dbConfig = resolveDatabaseConfig();

export const config = {
  nodeEnv,
  port: parseInt(isTest ? (process.env.TEST_PORT || '5009') : (process.env.PORT || '5001'), 10),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:8443',
  isDev: nodeEnv === 'development',
  isTest,
  enableDemoAccounts: process.env.ENABLE_DEMO_ACCOUNTS !== 'false' && (nodeEnv !== 'production' || process.env.ENABLE_DEMO_ACCOUNTS === 'true'),
  demoUserPassword: process.env.DEMO_USER_PASSWORD || 'DemoPassword123!',

  database: {
    url: dbConfig.url,
    migrationUrl: dbConfig.migrationUrl,
    dbName: dbConfig.dbName,
    pool: {
      min: parseInt(process.env.DB_POOL_MIN || (isTest ? '1' : '2'), 10),
      max: parseInt(process.env.DB_POOL_MAX || (isTest ? '5' : '10'), 10),
    },
    statementTimeout: parseInt(process.env.DB_STATEMENT_TIMEOUT_MS || (isTest ? '10000' : '30000'), 10),
  },

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'dev-access-secret-change-in-production',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret-change-in-production',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },

  cookie: {
    secret: process.env.COOKIE_SECRET || 'dev-cookie-secret-change-in-production',
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
  },
};
