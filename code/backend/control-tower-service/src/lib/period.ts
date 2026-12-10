/**
 * Reads `from` and `to` from a request and splits a period into weeks, for the insights (US-CT-34).
 *
 * @module lib/period
 */
import { ValidationError } from './errors.js';
import type { Period } from '../types/index.js';

/** Number of weeks shown when the request gives no period (US-CT-34 AC1). */
export const DEFAULT_WEEKS = 12;

/** The longest period that can be asked for: two years, enough to compare this Christmas with the last one. */
export const MAX_WEEKS = 104;

/** One day in milliseconds. */
export const DAY_IN_MS = 24 * 60 * 60 * 1000;

/** One week in milliseconds. */
export const WEEK_IN_MS = 7 * DAY_IN_MS;

/** The employees work in the Netherlands, so a day and a week start at midnight there, as the frontend shows. */
const TIME_ZONE = 'Europe/Amsterdam';

/** Writes a moment as its date in Amsterdam: en-CA writes dates as YYYY-MM-DD. */
const amsterdamDate = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/**
 * The day a moment falls on in Amsterdam, as 00:00 UTC of that date. Summer and winter time are handled by Intl.
 *
 * @example localDay(new Date('2026-11-22T23:30:00Z')) // 2026-11-23T00:00:00.000Z: Monday 00:30 in Amsterdam
 */
export const localDay = (moment: Date): Date => new Date(`${amsterdamDate.format(moment)}T00:00:00Z`);

/**
 * The Monday of the week a day falls in, as 00:00 UTC of that date.
 *
 * @param day - A date at 00:00 UTC, such as from {@link localDay}.
 * @example weekStart(new Date('2026-11-29T00:00:00Z')) // 2026-11-23T00:00:00.000Z
 */
export const weekStart = (day: Date): Date => {
  const start = new Date(day);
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
 * Reads the period that is asked for: by default the last {@link DEFAULT_WEEKS} weeks up to today in Amsterdam.
 *
 * @param query - The request's query string, e.g. `{ from: '2026-09-07', to: '2026-11-29' }`.
 * @throws {ValidationError} When `from` or `to` is not a date, `from` is after `to`, or the period is longer than {@link MAX_WEEKS} weeks.
 */
export const parsePeriod = (query: Record<string, unknown>): Period => {
  const to = dateOf('to', query.to, localDay(new Date()));
  const from = dateOf('from', query.from, new Date(weekStart(to).getTime() - (DEFAULT_WEEKS - 1) * WEEK_IN_MS));
  if (from > to) throw new ValidationError('from must be on or before to (today when not given).');
  // A typo such as 0026 instead of 2026 would otherwise ask for thousands of weeks
  const weeks = (weekStart(to).getTime() - weekStart(from).getTime()) / WEEK_IN_MS + 1;
  if (weeks > MAX_WEEKS) throw new ValidationError(`The period can be at most ${MAX_WEEKS} weeks.`);
  return { from, to };
};
