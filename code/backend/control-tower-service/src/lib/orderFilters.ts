/**
 * Reads the filters of `GET /orders` from a request (products/api-specification.md, Control Tower: filter on `status`).
 *
 * @module lib/orderFilters
 */
import { ValidationError } from './errors.js';
import { OrderStatus } from '../generated/prisma/enums.js';
import type { OrderFilters } from '../types/index.js';

/** Every status the filter accepts, for example `PRINTING`. */
const STATUSES: string[] = Object.values(OrderStatus);

/** Narrows a string to an OrderStatus. */
const isOrderStatus = (value: string): value is OrderStatus => STATUSES.includes(value);

/**
 * Reads the filters that are asked for. A filter that is not given is left out, so it filters nothing.
 *
 * @param query - The request's query string, e.g. `{ status: 'PRINTING' }`.
 * @throws {ValidationError} When `status` is not an OrderStatus.
 */
export const parseOrderFilters = (query: Record<string, unknown>): OrderFilters => {
  if (query.status === undefined) return {};
  const status = String(query.status);
  if (!isOrderStatus(status)) throw new ValidationError(`status must be one of ${STATUSES.join(', ')}.`);
  return { status };
};
