/**
 * Live updates for the overview with Server-Sent Events (observer pattern):
 * every open overview subscribes, and every processed event notifies them all.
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

/** Tells every open overview that orders changed, so it reloads them. */
export function notifyOrdersChanged(): void {
  for (const res of subscribers) res.write('data: orders-changed\n\n');
}
