/**
 * Tests for the date helpers of the table and the delay form.
 *
 * @module tests/lib/format
 */
import { describe, it, expect } from 'vitest';
import { addDays, daysBetween, formatDate, toDateInputValue } from '../../src/lib/format.js';

describe('formatDate', () => {
  it('shows the day, the short month and the year', () => {
    expect(formatDate('2026-12-16T10:00:00.000Z')).toBe('16 Dec 2026');
  });
});

describe('toDateInputValue', () => {
  it('gives the date as the value of a date field', () => {
    expect(toDateInputValue('2026-12-16T10:00:00.000Z')).toBe('2026-12-16');
  });

  it('uses the Amsterdam date, like the table, also late in the evening UTC', () => {
    // 23:30 UTC is already 00:30 the next day in Amsterdam
    expect(toDateInputValue('2026-12-16T23:30:00.000Z')).toBe('2026-12-17');
    expect(formatDate('2026-12-16T23:30:00.000Z')).toBe('17 Dec 2026');
  });
});

describe('addDays', () => {
  it('gives the next day, also at the end of a month and a year', () => {
    expect(addDays('2026-12-16', 1)).toBe('2026-12-17');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('stays on whole days across the switch to summer time', () => {
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
  });
});

describe('daysBetween', () => {
  it('counts the days to a later date', () => {
    expect(daysBetween('2026-12-16', '2026-12-19')).toBe(3);
  });

  it('counts whole days across the switch to summer time', () => {
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
  });

  it('gives 0 for the same date and a negative number for an earlier one', () => {
    expect(daysBetween('2026-12-16', '2026-12-16')).toBe(0);
    expect(daysBetween('2026-12-16', '2026-12-14')).toBe(-2);
  });
});
