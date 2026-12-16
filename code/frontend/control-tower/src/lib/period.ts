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
