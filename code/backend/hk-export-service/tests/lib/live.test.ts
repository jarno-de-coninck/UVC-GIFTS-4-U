/**
 * Unit tests for the live updates in `lib/live.ts`, with fake connections.
 *
 * @module tests/lib/live
 */
import { describe, it, expect } from '@jest/globals';
import { subscribe, notifyRestockOrdersChanged } from '../../src/lib/live.js';
import { fakeConnection } from '../helpers/connection.js';

/** Tests for US-HK-06 AC2: every open table hears that restock orders changed. */
describe('live updates', () => {
  it('opens an event stream for a new table', () => {
    const connection = fakeConnection();

    subscribe(connection.res);

    expect(connection.res.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({ 'Content-Type': 'text/event-stream' }));
    connection.close();
  });

  it('sends a message to every open table when restock orders change', () => {
    const first = fakeConnection();
    const second = fakeConnection();
    subscribe(first.res);
    subscribe(second.res);

    notifyRestockOrdersChanged();

    expect(first.write).toHaveBeenCalledWith('data: restock-orders-changed\n\n');
    expect(second.write).toHaveBeenCalledWith('data: restock-orders-changed\n\n');
    first.close();
    second.close();
  });

  it('stops sending to a table that was closed', () => {
    const connection = fakeConnection();
    subscribe(connection.res);
    connection.close();

    notifyRestockOrdersChanged();

    expect(connection.write).not.toHaveBeenCalled();
  });
});
