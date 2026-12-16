/**
 * Formats dates for the restock orders table and the delay form.
 * A fixed time zone, so the table, the form and the tests show the same date on every computer.
 */
const TIME_ZONE = 'Europe/Amsterdam';
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** For example "16 Dec 2026". */
export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE });

/** The date in the fixed time zone as the value of an `<input type="date">`, for example "2026-12-16". */
export function toDateInputValue(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: TIME_ZONE }).formatToParts(
    new Date(iso)
  );
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** The `<input type="date">` value a number of days later, for example "2026-12-17" for "2026-12-16" and 1. */
export function addDays(value: string, days: number): string {
  // Midnight UTC, like daysBetween, so summer time can't move the result to another day
  return new Date(Date.parse(value) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Whole days from one `<input type="date">` value to another, for example 3; 0 or less when `to` is not later. */
export function daysBetween(from: string, to: string): number {
  // Both parse as midnight UTC, so a switch to or from summer time can't add or lose an hour
  return Math.round((Date.parse(to) - Date.parse(from)) / MS_PER_DAY);
}
