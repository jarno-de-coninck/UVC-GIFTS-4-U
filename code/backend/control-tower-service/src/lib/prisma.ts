/**
 * The service-wide Prisma client, connected to the SQLite database in `DATABASE_URL`.
 *
 * @module lib/prisma
 */
import { PrismaClient } from '../generated/prisma/client.js';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL || 'file:./data/database.sqlite',
});

/** Shared database client. */
export const prisma = new PrismaClient({ adapter });
