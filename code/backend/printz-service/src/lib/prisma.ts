/**
 * The service-wide Prisma client for the PRINTZ database.
 *
 * Only printz-service connects to this database (PZ-TR003). It reads
 * `DATABASE_URL` when the module is loaded, so `dotenv/config` must be
 * imported before this module.
 *
 * @module lib/prisma
 */
import { PrismaClient } from '../generated/prisma/client.js';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL || 'file:./data/database.sqlite',
});

/** Shared client of the PRINTZ database. */
export const prisma = new PrismaClient({ adapter });
