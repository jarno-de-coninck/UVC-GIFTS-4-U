import { PrismaClient } from '../generated/prisma/client.js';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

/**
 * Prisma client for the DHL database. DHL only connects to its own database (US-DHL-16 AC1, AC3).
 *
 * @module lib/prisma
 */
const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL || 'file:./data/database.sqlite',
});

export const prisma = new PrismaClient({ adapter });
