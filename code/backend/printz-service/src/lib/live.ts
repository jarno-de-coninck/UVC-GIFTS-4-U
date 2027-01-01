/**
 * Live updates for the print queue page with Server-Sent Events (observer
 * pattern): every open page subscribes, and every saved change of a print job
 * notifies them all (US-PZ-08 AC3).
 *
 * @module lib/live
 */

/** The part of an open HTTP response that live updates use. An Express Response has all of it. */
export interface Connection {
  writeHead(statusCode: number, headers: Record<string, string>): unknown;
  flushHeaders(): void;
  write(chunk: string): unknown;
  on(event: 'close', listener: () => void): unknown;
}

const subscribers = new Set<Connection>();

/** Keeps the response open as an event stream until the browser closes it. */
export function subscribe(res: Connection): void {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  subscribers.add(res);
  res.on('close', () => subscribers.delete(res));
}

/**
 * Tells every open page that print jobs changed, so it reloads the queue.
 * Call it after the transaction is committed, so the page never reloads a
 * change that is rolled back after all.
 */
export function notifyPrintJobsChanged(): void {
  for (const res of subscribers) res.write('data: print-jobs-changed\n\n');
}
