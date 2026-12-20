/**
 * Creates a fresh SQLite database for one test file, and empties it between tests.
 *
 * @module tests/helpers/testDatabase
 */
import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
// Type-only import: it is removed when compiled, so it doesn't load the Prisma client before the test database exists
import type { PrismaClient } from '../../src/generated/prisma/client.js';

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

/**
 * Deletes every order and everything that points to it. The partners stay.
 * Children first, because they point to their order. A new table only needs one new line here.
 *
 * @param prisma - The client of the test file.
 */
export async function clearOrders(prisma: PrismaClient): Promise<void> {
  // The commands about the orders: no relation, but they belong to the actions below
  await prisma.outboxEvent.deleteMany();
  await prisma.partnerAction.deleteMany();
  await prisma.orderReturn.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.orderException.deleteMany();
  await prisma.orderEvent.deleteMany();
  await prisma.trackedOrderItem.deleteMany();
  await prisma.trackedOrder.deleteMany();
}
