/**
 * Consumer instances, wired to their real dependencies.
 *
 * @module consumers
 */
import { PrintRequestConsumer } from './PrintRequestConsumer.js';
import { prisma } from '../lib/prisma.js';

/** Shared print order consumer, saving to the PRINTZ database. */
export const printRequestConsumer = new PrintRequestConsumer(prisma);
