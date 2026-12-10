/**
 * Unit tests for reading the filters of `GET /orders` in `lib/orderFilters.ts`.
 *
 * @module tests/lib/orderFilters
 */
import { describe, it, expect } from '@jest/globals';
import { parseOrderFilters } from '../../src/lib/orderFilters.js';
import { ValidationError } from '../../src/lib/errors.js';

describe('parseOrderFilters', () => {
  it('filters nothing when no status is asked for', () => {
    expect(parseOrderFilters({})).toEqual({});
  });

  it('US-CT-13 AC1: reads the status from the query string', () => {
    expect(parseOrderFilters({ status: 'PRINTING' })).toEqual({ status: 'PRINTING' });
  });

  it.each([
    ['an unknown status', { status: 'LOST' }],
    ['a status in lower case', { status: 'printing' }],
    ['an empty status', { status: '' }],
    ['two statuses', { status: ['PRINTING', 'IN_TRANSIT'] }],
  ])('rejects %s', (_, query) => {
    expect(() => parseOrderFilters(query)).toThrow(ValidationError);
  });
});
