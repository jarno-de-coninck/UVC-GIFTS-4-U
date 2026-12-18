/**
 * Consumer instances, wired to their real dependencies.
 *
 * @module consumers
 */
import { PrintRequestConsumer } from './PrintRequestConsumer.js';
import { ShipmentConsumer } from './ShipmentConsumer.js';
import { prisma } from '../lib/prisma.js';

/** Shared print order consumer, saving to the PRINTZ database. */
export const printRequestConsumer = new PrintRequestConsumer(prisma);

/** Shared delivery consumer, queueing print jobs in the PRINTZ database once their blanks arrive. */
export const shipmentConsumer = new ShipmentConsumer(prisma);
