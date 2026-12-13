/**
 * Live updates for the restock order table with Server-Sent Events (observer
 * pattern): every open table subscribes, and every saved change notifies them all.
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

/** Tells every open table that restock orders changed, so it reloads them. */
export function notifyRestockOrdersChanged(): void {
  for (const res of subscribers) res.write('data: restock-orders-changed\n\n');
}
