/**
 * Consumer instances, wired to their real dependencies.
 *
 * @module consumers
 */
import { RestockOrderConsumer } from './RestockOrderConsumer.js';
import { prisma } from '../lib/prisma.js';

/** Shared restock order consumer, saving to the HK database. */
export const restockOrderConsumer = new RestockOrderConsumer(prisma);
