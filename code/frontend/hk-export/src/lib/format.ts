/**
 * Formats dates for the restock orders table.
 * A fixed time zone, so the table and the tests show the same date on every computer.
 */
const TIME_ZONE = 'Europe/Amsterdam';

/** For example "16 Dec 2026". */
export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE });
