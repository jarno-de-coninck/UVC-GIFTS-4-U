/**
 * Gives a test file its own, freshly migrated SQLite database.
 *
 * @module tests/helpers/testDatabase
 */
import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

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

/**
 * Makes the database refuse every outbox row of one event type, as if writing
 * the outbox fails halfway through a transaction (US-PZ-13 AC1). A real SQLite
 * trigger instead of a mock, so the test proves what the real transaction rolls back.
 *
 * @param db - Prisma client of the test database.
 * @param eventType - The event type whose outbox rows fail, e.g. `print.started`.
 * @returns A function that removes the trigger again.
 */
export async function failOutboxWrites(db: PrismaClient, eventType: string): Promise<() => Promise<void>> {
  // RAISE(ABORT) fails the INSERT, and with it the transaction the INSERT is part of. Prisma reports it
  // with its own message, so tests check which call failed, not this text
  await db.$executeRawUnsafe(`
    CREATE TRIGGER fail_outbox_write BEFORE INSERT ON outbox_event
    WHEN NEW.event_type = '${eventType}'
    BEGIN SELECT RAISE(ABORT, 'outbox write failed'); END;
  `);
  return async () => {
    await db.$executeRawUnsafe('DROP TRIGGER IF EXISTS fail_outbox_write');
  };
}
