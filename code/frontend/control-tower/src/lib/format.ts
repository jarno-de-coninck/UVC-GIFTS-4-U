/**
 * Formats dates for the overview and the timeline of an order.
 * A fixed time zone, so the overview and the tests show the same date on every computer.
 */
const TIME_ZONE = 'Europe/Amsterdam';

/** For example "2 Dec 2026". */
export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE });

/** For example "2 Dec", short enough to fit under a bar of a chart. */
export const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: TIME_ZONE });

/** For example "26 Nov, 15:03". */
export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE });
