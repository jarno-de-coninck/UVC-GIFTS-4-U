/**
 * Unit tests for the date formatting in `src/lib/format.ts`.
 *
 * @module tests/lib/format
 */
import { describe, it, expect } from 'vitest';
import { formatDate, formatDateTime, formatDay } from '../../src/lib/format.js';

/** Tests for formatDate: a readable date in the Dutch time zone. */
describe('formatDate', () => {
  it('writes the day, short month and year', () => {
    expect(formatDate('2026-12-02T17:00:00.000Z')).toBe('2 Dec 2026');
  });

  it('uses the Dutch date, also when it is already the next day there', () => {
    // 23:30 UTC on 1 December is 00:30 on 2 December in Amsterdam
    expect(formatDate('2026-12-01T23:30:00.000Z')).toBe('2 Dec 2026');
  });
});

/** Tests for formatDay: a short date that fits under a bar of a chart. */
describe('formatDay', () => {
  it('US-CT-34 AC1: writes the day and short month, without the year', () => {
    expect(formatDay('2026-11-23')).toBe('23 Nov');
  });
});

/** Tests for formatDateTime: a readable date and time in the Dutch time zone. */
describe('formatDateTime', () => {
  it('writes the day, short month and the Dutch time in winter (UTC+1)', () => {
    expect(formatDateTime('2026-11-26T14:03:00.000Z')).toBe('26 Nov, 15:03');
  });

  it('writes the Dutch time in summer (UTC+2)', () => {
    expect(formatDateTime('2026-07-01T12:00:00.000Z')).toBe('1 Jul, 14:00');
  });
});
