/**
 * Tests for the van estimate (US-DHL-03 AC1-AC3).
 *
 * `estimateVans` is tested with the seeded capacities; `loadVanTypes` uses a
 * real, migrated SQLite test database, so the tests prove the capacities
 * come from the VAN_CAPACITY table.
 *
 * @module tests/shipments/vanEstimate
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { estimateVans, loadVanTypes, type VanType } from '../../src/shipments/vanEstimate.js';

/** The same capacities as the seed_van_capacity migration. */
const VANS: VanType[] = [
  { vanType: 'SMALL_VAN', maxWeightKg: 750, maxVolumeCm3: 3_500_000 },
  { vanType: 'MEDIUM_VAN', maxWeightKg: 1200, maxVolumeCm3: 8_000_000 },
  { vanType: 'LARGE_VAN', maxWeightKg: 1500, maxVolumeCm3: 14_000_000 },
];

describe('estimateVans', () => {
  it('estimates 1 × small van for a parcel that fits in a small van (AC1)', () => {
    expect(estimateVans(2.5, 12_000, VANS)).toEqual({ vanType: 'SMALL_VAN', vanCount: 1 });
  });

  it('still uses 1 small van when the parcel exactly fills it', () => {
    expect(estimateVans(750, 3_500_000, VANS)).toEqual({ vanType: 'SMALL_VAN', vanCount: 1 });
  });

  it('estimates a bigger van for a parcel that is too heavy for a small van (AC2)', () => {
    expect(estimateVans(1000, 12_000, VANS)).toEqual({ vanType: 'MEDIUM_VAN', vanCount: 1 });
  });

  it('estimates a bigger van for a parcel that is too big for a small van (AC2)', () => {
    expect(estimateVans(100, 10_000_000, VANS)).toEqual({ vanType: 'LARGE_VAN', vanCount: 1 });
  });

  it('estimates more than one van for a parcel that does not fit in the largest van (AC2)', () => {
    expect(estimateVans(4000, 12_000, VANS)).toEqual({ vanType: 'LARGE_VAN', vanCount: 3 });
  });

  it('lets weight or volume decide, whichever fills the vans first', () => {
    // 2 large vans by weight, 3 by volume
    expect(estimateVans(3000, 30_000_000, VANS)).toEqual({ vanType: 'LARGE_VAN', vanCount: 3 });
  });

  it('picks the smaller van when two van types need the same number of vans', () => {
    // 2 medium vans or 2 large vans: the medium van is enough
    expect(estimateVans(2000, 12_000, VANS)).toEqual({ vanType: 'MEDIUM_VAN', vanCount: 2 });
  });

  it('fails when there are no van types', () => {
    expect(() => estimateVans(2.5, 12_000, [])).toThrow('van capacity table is empty');
  });
});

describe('loadVanTypes (AC3)', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    createTestDatabase('test-van-estimate');
    // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
    prisma = (await import('../../src/lib/prisma.js')).prisma;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('reads the seeded van capacity table, smallest van first', async () => {
    expect(await loadVanTypes(prisma)).toEqual(VANS);
  });

  it('uses a changed capacity in the table for the next estimate', async () => {
    const parcel = { weightKg: 900, volumeCm3: 12_000 };
    expect(estimateVans(parcel.weightKg, parcel.volumeCm3, await loadVanTypes(prisma)).vanType).toBe('MEDIUM_VAN');

    await prisma.vanCapacity.update({ where: { vanType: 'SMALL_VAN' }, data: { maxWeightKg: 1000 } });

    expect(estimateVans(parcel.weightKg, parcel.volumeCm3, await loadVanTypes(prisma)).vanType).toBe('SMALL_VAN');
  });
});
