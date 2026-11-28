import { basename, dirname } from 'node:path';
import { passwordHash } from '../../src/lib/auth';
import { run } from '../../src/lib/database';

const { DATABASE_PATH, PLATFORM_ADMIN_USER_ID, VITCO_E2E_ADMIN_EMAIL, VITCO_E2E_ADMIN_PASSWORD } =
  process.env;

if (
  !DATABASE_PATH ||
  basename(DATABASE_PATH) !== 'test.sqlite' ||
  !basename(dirname(DATABASE_PATH)).startsWith('vitrin-e2e-') ||
  !PLATFORM_ADMIN_USER_ID ||
  !VITCO_E2E_ADMIN_EMAIL ||
  !VITCO_E2E_ADMIN_PASSWORD
) {
  throw new Error('Playwright database and admin credentials are required.');
}

run(
  'INSERT INTO users (id,name,email,password,created_at) VALUES (?,?,?,?,?)',
  PLATFORM_ADMIN_USER_ID,
  'مدیر آزمون ویتکو',
  VITCO_E2E_ADMIN_EMAIL,
  passwordHash(VITCO_E2E_ADMIN_PASSWORD),
  new Date().toISOString(),
);
