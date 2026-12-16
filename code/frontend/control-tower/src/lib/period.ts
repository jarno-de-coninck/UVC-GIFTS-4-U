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
