/**
 * Consumer instances, wired to their real dependencies.
 *
 * @module consumers
 */
import { StockLevelConsumer } from './StockLevelConsumer.js';
import { prisma } from '../lib/prisma.js';

/** Shared stock level consumer, saving to the webshop database. */
export const stockLevelConsumer = new StockLevelConsumer(prisma);
