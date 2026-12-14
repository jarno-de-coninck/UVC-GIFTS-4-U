/**
 * Consumer instances, wired to their real dependencies.
 *
 * @module consumers
 */
import { TransportRequestConsumer } from './TransportRequestConsumer.js';
import { prisma } from '../lib/prisma.js';

/** Shared transport request consumer, saving to the DHL database. */
export const transportRequestConsumer = new TransportRequestConsumer(prisma);
