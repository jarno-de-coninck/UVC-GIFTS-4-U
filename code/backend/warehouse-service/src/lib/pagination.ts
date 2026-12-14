import { ValidationError } from './errors.js';

export interface PaginationParams {
  page: number;
  pageSize: number;
}

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

function parsePositiveInt(value: unknown, name: string, defaultValue: number): number {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    throw new ValidationError(`${name} must be a positive integer.`);
  }
  return Number.parseInt(value, 10);
}

export function parsePagination(query: Record<string, unknown>): PaginationParams {
  const page = parsePositiveInt(query.page, 'page', DEFAULT_PAGE);
  const pageSize = parsePositiveInt(query.page_size, 'page_size', DEFAULT_PAGE_SIZE);

  if (pageSize > MAX_PAGE_SIZE) {
    throw new ValidationError(`page_size must be at most ${MAX_PAGE_SIZE}.`);
  }

  return { page, pageSize };
}
