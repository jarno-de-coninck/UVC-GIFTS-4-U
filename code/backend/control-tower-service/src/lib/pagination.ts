/**
 * Reads `page` and `page_size` from a request, for every list endpoint (products/api-specification.md, General).
 *
 * @module lib/pagination
 */
import { ValidationError } from './errors.js';
import type { Pagination } from '../types/index.js';

/** Page size when the request gives none, as in the list example of the API spec. */
export const DEFAULT_PAGE_SIZE = 25;

/**
 * Reads a positive whole number from the query string.
 *
 * @returns The number, or the fallback when the value is missing.
 * @throws {ValidationError} When the value is not a positive whole number.
 */
const positiveInt = (name: string, value: unknown, fallback: number): number => {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new ValidationError(`${name} must be a positive whole number.`);
  return number;
};

/**
 * Reads the page that is asked for, starting at page 1 with {@link DEFAULT_PAGE_SIZE} items.
 *
 * @param query - The request's query string, e.g. `{ page: '2', page_size: '10' }`.
 * @throws {ValidationError} When `page` or `page_size` is not a positive whole number.
 */
export const parsePagination = (query: Record<string, unknown>): Pagination => ({
  page: positiveInt('page', query.page, 1),
  pageSize: positiveInt('page_size', query.page_size, DEFAULT_PAGE_SIZE),
});
