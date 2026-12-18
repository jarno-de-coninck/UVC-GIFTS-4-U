/**
 * Pages for every list endpoint (products/api-specification.md, General):
 * lists accept `page` and `page_size` and return
 * `{ "data": [...], "page": 1, "page_size": 25, "total": 140 }`.
 *
 * @module lib/pagination
 */
import { z } from 'zod';

/** Page size when the request gives none, as in the list example of the API spec. */
export const DEFAULT_PAGE_SIZE = 25;

/** A positive whole number from the query string, or `fallback` when it is missing. */
const positiveInt = (name: string, fallback: number) => {
  const message = `${name} must be a positive whole number`;
  return z.coerce.number({ error: message }).int(message).min(1, message).default(fallback);
};

/**
 * The `page` and `page_size` of a list request. Query strings are text, so
 * the numbers are coerced; a missing value starts at page 1 with
 * {@link DEFAULT_PAGE_SIZE} items.
 *
 * @example
 * PaginationQuery.parse({ page: '2', page_size: '10' }); // { page: 2, page_size: 10 }
 */
export const PaginationQuery = z.object({
  page: positiveInt('page', 1),
  page_size: positiveInt('page_size', DEFAULT_PAGE_SIZE),
});

/** Which page of a list is asked for. */
export type Pagination = z.infer<typeof PaginationQuery>;

/** One page of a list, in the list format of the API spec. */
export interface Page<T> {
  data: T[];
  page: number;
  page_size: number;
  /** Number of items in the whole list, not only on this page. */
  total: number;
}
