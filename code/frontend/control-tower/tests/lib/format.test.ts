/**
 * Unit tests for the date formatting in `src/lib/format.ts`.
 *
 * @module tests/lib/format
 */
import { describe, it, expect } from 'vitest';
import { formatDate } from '../../src/lib/format.js';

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
