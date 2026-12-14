/**
 * The van estimate of a shipment (DHL-FR003, US-DHL-03).
 *
 * @module shipments/vanEstimate
 */
import type { PrismaClient } from '../generated/prisma/client.js';

/** One row of the van capacity table. */
export type VanType = {
  vanType: string;
  maxWeightKg: number;
  maxVolumeCm3: number;
};

/** Which van and how many of them a shipment needs, e.g. 1 × `SMALL_VAN`. */
export type VanEstimate = {
  vanType: string;
  vanCount: number;
};

/**
 * Reads the van types from the VAN_CAPACITY table, smallest first (US-DHL-03 AC3).
 *
 * The capacities are never in the code: changing a row in the table changes
 * the next estimate.
 *
 * @param db - Prisma client of the DHL database.
 */
export async function loadVanTypes(db: PrismaClient): Promise<VanType[]> {
  const rows = await db.vanCapacity.findMany({ orderBy: [{ maxVolumeCm3: 'asc' }, { maxWeightKg: 'asc' }] });
  return rows.map((row) => ({
    vanType: row.vanType,
    maxWeightKg: row.maxWeightKg.toNumber(),
    maxVolumeCm3: row.maxVolumeCm3.toNumber(),
  }));
}

/**
 * Estimates the van type and the number of vans for a parcel.
 *
 * The rule is: as few vans as possible, and of those the smallest van type.
 * So a parcel that fits in one small van gets 1 × the small van (AC1); a parcel
 * that is too heavy or too big for it gets a bigger van; and a parcel that does
 * not fit in any single van gets several of the van that needs the fewest
 * trips, normally the largest (AC2). Weight and volume are both checked: the
 * one that fills the van first decides.
 *
 * @param weightKg - Weight of the parcel, greater than 0.
 * @param volumeCm3 - Volume of the parcel, greater than 0.
 * @param vanTypes - The van capacity table, smallest first (see {@link loadVanTypes}).
 * @throws When the van capacity table is empty.
 *
 * @example
 * estimateVans(2.5, 12000, vanTypes); // { vanType: 'SMALL_VAN', vanCount: 1 }
 */
export function estimateVans(weightKg: number, volumeCm3: number, vanTypes: VanType[]): VanEstimate {
  let best: VanEstimate | null = null;

  for (const van of vanTypes) {
    const vanCount = Math.max(1, Math.ceil(weightKg / van.maxWeightKg), Math.ceil(volumeCm3 / van.maxVolumeCm3));
    // Strictly fewer vans only, so with the same count the smaller van (earlier in the list) wins
    if (!best || vanCount < best.vanCount) best = { vanType: van.vanType, vanCount };
  }

  if (!best) throw new Error('The van capacity table is empty, so no van can be estimated');
  return best;
}
