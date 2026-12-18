/**
 * Tests for the order of the print job statuses (US-PZ-02 AC4).
 *
 * @module tests/printJobs/printJobStatus
 */
import { describe, it, expect } from '@jest/globals';
import type { PrintJobStatus } from '../../src/generated/prisma/client.js';
import { nextStatus } from '../../src/printJobs/printJobStatus.js';

describe('nextStatus', () => {
  it.each<[PrintJobStatus, PrintJobStatus | null]>([
    ['WAITING_FOR_BLANKS', null],
    ['QUEUED', 'PRINTING'],
    ['PRINTING', 'PRINTED'],
    ['PRINTED', 'READY_TO_SHIP'],
    ['READY_TO_SHIP', null],
    // Back to the queue through print-again, not through advance (US-PZ-10 AC3)
    ['FAILED', null],
  ])('gives %s the next status %s', (status, next) => {
    expect(nextStatus(status)).toBe(next);
  });

  it('never skips a step: a queued job goes through printing and printed to ready to ship', () => {
    const steps: PrintJobStatus[] = ['QUEUED'];
    for (let status = nextStatus('QUEUED'); status; status = nextStatus(status)) steps.push(status);

    expect(steps).toEqual(['QUEUED', 'PRINTING', 'PRINTED', 'READY_TO_SHIP']);
  });
});
