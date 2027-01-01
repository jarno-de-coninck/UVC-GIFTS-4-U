/**
 * Unit tests for the date and time formats of the print queue.
 *
 * @module tests/lib/format
 */
import { describe, it, expect } from 'vitest';
import { formatDate, formatTime } from '../../src/lib/format.js';

describe('formatDate', () => {
  it('shows the day, the short month and the year', () => {
    expect(formatDate('2026-12-16T10:00:00.000Z')).toBe('16 Dec 2026');
  });

  it('uses the Dutch time zone, so a job just before midnight UTC is already the next day', () => {
    expect(formatDate('2026-12-16T23:30:00.000Z')).toBe('17 Dec 2026');
  });
});

describe('formatTime', () => {
  it('shows the time with seconds in the Dutch time zone', () => {
    expect(formatTime(new Date('2026-12-16T13:05:32.000Z'))).toBe('14:05:32');
  });
});
