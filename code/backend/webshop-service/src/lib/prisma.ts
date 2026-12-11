/**
 * The service-wide Prisma client for the webshop database.
 *
 * Only the webshop-service connects to this database (WS-TR002): other services get
 * the webshop's data through its API and events.
 *
 * @module lib/prisma
 */
import { PrismaClient } from '../generated/prisma/client.js';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL || 'file:./data/database.sqlite',
});

/** Shared client; reads `DATABASE_URL` when this module is loaded. */
export const prisma = new PrismaClient({ adapter });
