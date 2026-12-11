/**
 * A fake open restock order table for tests of the live updates.
 *
 * @module tests/helpers/connection
 */
import { jest } from '@jest/globals';
import type { Connection } from '../../src/lib/live.js';

/** A fake connection that records what is written to it, and that the test can close like a browser does. */
export function fakeConnection() {
  let onClose = () => {};
  const write = jest.fn<Connection['write']>();
  const res: Connection = {
    writeHead: jest.fn<Connection['writeHead']>(),
    flushHeaders: jest.fn<Connection['flushHeaders']>(),
    write,
    on: (_event, listener) => (onClose = listener),
  };
  return { res, write, close: () => onClose() };
}
