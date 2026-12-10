/**
 * Reads `from` and `to` from a request and splits a period into weeks, for the insights (US-CT-34).
 *
 * @module lib/period
 */
import { ValidationError } from './errors.js';
import type { Period } from '../types/index.js';

/** Number of weeks shown when the request gives no period (US-CT-34 AC1). */
export const DEFAULT_WEEKS = 12;

/** One week in milliseconds. */
export const WEEK_IN_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The start of the week a moment falls in: Monday 00:00 UTC.
 *
 * @example weekStart(new Date('2026-11-29T23:00:00Z')) // 2026-11-23T00:00:00.000Z
 */
export const weekStart = (date: Date): Date => {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  // getUTCDay is 0 on Sunday, so Sunday goes back 6 days and Monday 0
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return start;
};

/** The start of every week from the week of `from` up to and including the week of `to`. */
export const weeksOf = ({ from, to }: Period): Date[] => {
  const weeks: Date[] = [];
  for (let week = weekStart(from); week <= to; week = new Date(week.getTime() + WEEK_IN_MS)) weeks.push(week);
  return weeks;
};

/**
 * Reads a `YYYY-MM-DD` date from the query string.
 *
 * @returns The date at 00:00 UTC, or the fallback when the value is missing.
 * @throws {ValidationError} When the value is not a real date such as `2026-11-23`.
 */
const dateOf = (name: string, value: unknown, fallback: Date): Date => {
  if (value === undefined) return fallback;
  const date = new Date(`${String(value)}T00:00:00Z`);
  // The round trip also rejects dates that don't exist, such as 2026-02-31
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ValidationError(`${name} must be a date as YYYY-MM-DD.`);
  }
  return date;
};

/**
 * Reads the period that is asked for: by default the last {@link DEFAULT_WEEKS} weeks, including this one.
 *
 * @param query - The request's query string, e.g. `{ from: '2026-09-07', to: '2026-11-29' }`.
 * @throws {ValidationError} When `from` or `to` is not a date, or `from` is after `to`.
 */
export const parsePeriod = (query: Record<string, unknown>): Period => {
  const now = new Date();
  const to = dateOf('to', query.to, new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())));
  const from = dateOf('from', query.from, new Date(weekStart(to).getTime() - (DEFAULT_WEEKS - 1) * WEEK_IN_MS));
  if (from > to) throw new ValidationError('from must be on or before to.');
  return { from, to };
};
