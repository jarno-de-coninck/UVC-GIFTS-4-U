/**
 * Unit tests for reading `page` and `page_size` in `lib/pagination.ts`.
 *
 * @module tests/lib/pagination
 */
import { describe, it, expect } from '@jest/globals';
import { parsePagination } from '../../src/lib/pagination.js';
import { ValidationError } from '../../src/lib/errors.js';

describe('parsePagination', () => {
  it('starts at page 1 with 25 items when nothing is asked for', () => {
    expect(parsePagination({})).toEqual({ page: 1, pageSize: 25 });
  });

  it('reads page and page_size from the query string', () => {
    expect(parsePagination({ page: '3', page_size: '10' })).toEqual({ page: 3, pageSize: 10 });
  });

  it.each([
    ['page', { page: '0' }],
    ['page', { page: '-1' }],
    ['page', { page: '1.5' }],
    ['page_size', { page_size: 'abc' }],
  ])('rejects an invalid %s: %j', (name, query) => {
    expect(() => parsePagination(query)).toThrow(new ValidationError(`${name} must be a positive whole number.`));
  });
});
