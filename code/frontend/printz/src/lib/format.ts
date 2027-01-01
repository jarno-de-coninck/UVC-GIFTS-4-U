/**
 * Formats dates for the print queue.
 * A fixed time zone, so the table and the tests show the same date on every computer.
 */
const TIME_ZONE = 'Europe/Amsterdam';

/** For example "16 Dec 2026". */
export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE });

/** For example "14:05:32", for the confirmation of a scenario. */
export const formatTime = (date: Date) =>
  date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: TIME_ZONE });
