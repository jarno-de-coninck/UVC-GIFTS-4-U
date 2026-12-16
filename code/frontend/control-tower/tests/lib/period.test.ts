/**
 * Unit tests for the period the Insights page shows.
 *
 * @module tests/lib/period
 */
import { describe, it, expect } from 'vitest';
import { defaultPeriod, fromDayMonthYear, toDayMonthYear } from '../../src/lib/period.js';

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

/** Tests for writing and reading a day as DD-MM-YYYY. */
describe('DD-MM-YYYY', () => {
  it('writes YYYY-MM-DD as DD-MM-YYYY', () => {
    expect(toDayMonthYear('2025-12-15')).toBe('15-12-2025');
  });

  it('writes nothing for no day', () => {
    expect(toDayMonthYear('')).toBe('');
  });

  it('reads DD-MM-YYYY as YYYY-MM-DD', () => {
    expect(fromDayMonthYear('15-12-2025')).toBe('2025-12-15');
  });

  it('reads a single digit day and month, and spaces around it', () => {
    expect(fromDayMonthYear(' 1-2-2026 ')).toBe('2026-02-01');
  });

  it.each(['31-02-2026', '15-13-2025', '2025-12-15', '15/12/2025', '15-12-25', ''])('reads %j as no day', (text) => {
    expect(fromDayMonthYear(text)).toBe('');
  });
});
