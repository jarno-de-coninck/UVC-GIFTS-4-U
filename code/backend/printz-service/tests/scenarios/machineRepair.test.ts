/**
 * Tests for the state of the printer and confirming its repair (US-PZ-09 AC3).
 *
 * Uses a real, migrated SQLite test database.
 *
 * @module tests/scenarios/machineRepair
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { confirmMachineRepair, getMachineState, isMachineBrokenDown } from '../../src/scenarios/machineRepair.js';

const BROKE_DOWN_AT = new Date('2026-12-15T09:00:00Z');
const REPAIRED_AT = new Date('2026-12-15T12:00:00Z');

let prisma: PrismaClient;

const breakDown = (brokeDownAt = BROKE_DOWN_AT, reason = 'Print head of printer 2 broke down', delayHours = 24) =>
  prisma.machineBreakdown.create({ data: { reason, delayHours, brokeDownAt } });

beforeAll(async () => {
  createTestDatabase('test-machine-repair');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

beforeEach(async () => {
  await prisma.machineBreakdown.deleteMany();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('isMachineBrokenDown', () => {
  it('is false when the printer never broke down', async () => {
    await expect(isMachineBrokenDown(prisma)).resolves.toBe(false);
  });

  it('is true while a breakdown is not repaired', async () => {
    await breakDown();

    await expect(isMachineBrokenDown(prisma)).resolves.toBe(true);
  });

  it('is false again once every breakdown is repaired', async () => {
    await breakDown();
    await confirmMachineRepair(prisma, REPAIRED_AT);

    await expect(isMachineBrokenDown(prisma)).resolves.toBe(false);
  });
});

describe('getMachineState', () => {
  it('is WORKING when the printer never broke down', async () => {
    await expect(getMachineState(prisma)).resolves.toEqual({ status: 'WORKING' });
  });

  it('is BROKEN_DOWN with the reason and the expected repair: the moment it broke down plus the repair time', async () => {
    await breakDown();

    await expect(getMachineState(prisma)).resolves.toEqual({
      status: 'BROKEN_DOWN',
      reason: 'Print head of printer 2 broke down',
      broke_down_at: '2026-12-15T09:00:00.000Z',
      expected_repair_at: '2026-12-16T09:00:00.000Z',
    });
  });

  it('shows the latest breakdown when the printer broke down twice', async () => {
    await breakDown();
    await breakDown(new Date('2026-12-15T10:00:00Z'), 'Ink ran out', 2);

    await expect(getMachineState(prisma)).resolves.toMatchObject({ reason: 'Ink ran out', expected_repair_at: '2026-12-15T12:00:00.000Z' });
  });
});

describe('confirmMachineRepair', () => {
  it('returns REPAIRED and saves when the repair was confirmed', async () => {
    await breakDown();

    await expect(confirmMachineRepair(prisma, REPAIRED_AT)).resolves.toEqual({ outcome: 'REPAIRED', machine: { status: 'WORKING' } });

    expect((await prisma.machineBreakdown.findFirstOrThrow()).repairedAt).toEqual(REPAIRED_AT);
  });

  it('repairs every open breakdown at once', async () => {
    await breakDown();
    await breakDown(new Date('2026-12-15T10:00:00Z'));

    await confirmMachineRepair(prisma, REPAIRED_AT);

    expect(await prisma.machineBreakdown.count({ where: { repairedAt: null } })).toBe(0);
  });

  it('returns NOT_BROKEN_DOWN and changes nothing when the printer works', async () => {
    await breakDown();
    await confirmMachineRepair(prisma, REPAIRED_AT);

    await expect(confirmMachineRepair(prisma, new Date('2026-12-15T13:00:00Z'))).resolves.toEqual({ outcome: 'NOT_BROKEN_DOWN' });

    expect((await prisma.machineBreakdown.findFirstOrThrow()).repairedAt).toEqual(REPAIRED_AT);
  });
});
