/**
 * Creates a fresh SQLite database for one test file.
 *
 * @module tests/helpers/testDatabase
 */
import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';

/**
 * Points `DATABASE_URL` to `data/<name>.sqlite` and recreates it from the migrations.
 *
 * Every test file needs its own name, because Jest runs test files in parallel.
 * Call it before importing `lib/prisma.ts`, because the client reads `DATABASE_URL` when it is loaded.
 *
 * @param name - File name of the database, without `.sqlite`.
 */
export function createTestDatabase(name: string): void {
  // dotenv never overwrites a variable that is already set, so .env can't change this
  process.env.DATABASE_URL = `file:./data/${name}.sqlite`;
  rmSync(`data/${name}.sqlite`, { force: true });
  // Jest gives each test file its own copy of process.env, so pass it on to the child process explicitly
  execSync('npx prisma migrate deploy', { stdio: 'ignore', env: { ...process.env } });
}
