/**
 * Unit tests for the period the Insights page shows.
 *
 * @module tests/lib/period
 */
import { describe, it, expect } from 'vitest';
import { defaultPeriod } from '../../src/lib/period.js';

/** Tests for the period shown until the employee chooses one. */
describe('defaultPeriod', () => {
  it('US-CT-34 AC3: is the last 12 weeks, from a Monday up to today', () => {
    // Wednesday 16 December 2026
    expect(defaultPeriod(new Date(2026, 11, 16))).toEqual({ from: '2026-09-28', to: '2026-12-16' });
  });

  it('counts a Sunday in the week that started the Monday before', () => {
    expect(defaultPeriod(new Date(2026, 11, 20))).toEqual({ from: '2026-09-28', to: '2026-12-20' });
  });

  it('starts this week on a Monday', () => {
    expect(defaultPeriod(new Date(2026, 11, 21))).toEqual({ from: '2026-10-05', to: '2026-12-21' });
  });
});
