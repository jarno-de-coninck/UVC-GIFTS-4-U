/**
 * The period the Insights page shows (US-CT-34 AC3).
 *
 * @module lib/period
 */
import type { Period } from './types.js';

/** Number of weeks shown until the employee chooses a period, the same as the API's default. */
export const DEFAULT_WEEKS = 12;

/** Writes a day as YYYY-MM-DD in the browser's time zone: en-CA writes dates that way. */
export const isoDay = (day: Date) => day.toLocaleDateString('en-CA');

/**
 * The last {@link DEFAULT_WEEKS} weeks up to today: from the Monday 11 weeks before this week's Monday.
 *
 * @example defaultPeriod(new Date(2026, 11, 16)) // { from: '2026-09-28', to: '2026-12-16' }
 */
export const defaultPeriod = (today = new Date()): Period => {
  const from = new Date(today);
  // getDay is 0 on Sunday, so Sunday goes back 6 days to its Monday and Monday 0
  from.setDate(from.getDate() - ((from.getDay() + 6) % 7) - (DEFAULT_WEEKS - 1) * 7);
  return { from: isoDay(from), to: isoDay(today) };
};

/** The longest period the API gives: two years, the same as the API's limit. */
export const MAX_WEEKS = 104;

/** The Monday of the week of a YYYY-MM-DD day, in days since 1970. UTC, so summer time never makes a day 23 hours. */
const mondayOf = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  // getUTCDay is 0 on Sunday, so Sunday goes back 6 days to its Monday and Monday 0
  return date.getTime() / (24 * 60 * 60 * 1000) - ((date.getUTCDay() + 6) % 7);
};

/** Number of weeks the API shows for a period, counted as the API does: from the week of `from` up to the week of `to`. */
export const weeksIn = ({ from, to }: Period) => (mondayOf(to) - mondayOf(from)) / 7 + 1;

/**
 * Why the API would refuse a period, so the page can say so instead of loading.
 *
 * @returns The message to show, or '' when the period is fine.
 */
export const periodProblem = (period: Period) => {
  if (!period.from || !period.to) return 'Choose a start and an end date as DD-MM-YYYY.';
  if (period.from > period.to) return 'The start date must be on or before the end date.';
  if (weeksIn(period) > MAX_WEEKS) return `Choose a period of at most ${MAX_WEEKS} weeks.`;
  return '';
};

/**
 * Writes a YYYY-MM-DD day as DD-MM-YYYY, as Dutch employees write it.
 *
 * @example toDayMonthYear('2025-12-15') // '15-12-2025'
 */
export const toDayMonthYear = (day: string) => day.split('-').reverse().join('-');

/**
 * Reads a DD-MM-YYYY day the employee typed. A single digit day or month, such as 1-2-2026, is fine too.
 *
 * @returns The day as YYYY-MM-DD, or '' when the text is not a real date.
 * @example fromDayMonthYear('15-12-2025') // '2025-12-15'
 */
export const fromDayMonthYear = (text: string) => {
  const match = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(text.trim());
  if (!match) return '';
  const [, day, month, year] = match;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  // The round trip rejects days that don't exist, such as 31-02-2026
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : '';
};
