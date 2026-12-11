/**
 * Gives a test file its own, freshly migrated SQLite database.
 *
 * @module tests/helpers/testDatabase
 */
import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';

/**
 * Points `DATABASE_URL` at `data/<name>.sqlite`, deletes that file and runs
 * the real migrations on it. Call it before importing `src/lib/prisma.ts`,
 * which reads `DATABASE_URL` when it is loaded.
 *
 * @param name - File name of the test database, unique per test file.
 */
export function createTestDatabase(name: string): void {
  process.env.DATABASE_URL = `file:./data/${name}.sqlite`;
  rmSync(`data/${name}.sqlite`, { force: true });
  execSync('npx prisma migrate deploy', { stdio: 'ignore', env: { ...process.env } });
}
