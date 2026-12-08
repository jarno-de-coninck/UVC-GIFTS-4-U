/**
 * Unit tests for the live updates in `lib/live.ts`, with fake connections.
 *
 * @module tests/lib/live
 */
import { describe, it, expect } from '@jest/globals';
import { subscribe, notifyOrdersChanged } from '../../src/lib/live.js';
import { fakeConnection } from '../helpers/connection.js';

/** Tests for US-CT-02: every open overview hears that orders changed. */
describe('live updates', () => {
  it('opens an event stream for a new overview', () => {
    const connection = fakeConnection();

    subscribe(connection.res);

    expect(connection.res.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({ 'Content-Type': 'text/event-stream' }));
    connection.close();
  });

  it('sends a message to every open overview when orders change', () => {
    const first = fakeConnection();
    const second = fakeConnection();
    subscribe(first.res);
    subscribe(second.res);

    notifyOrdersChanged();

    expect(first.write).toHaveBeenCalledWith('data: orders-changed\n\n');
    expect(second.write).toHaveBeenCalledWith('data: orders-changed\n\n');
    first.close();
    second.close();
  });

  it('stops sending to an overview that was closed', () => {
    const connection = fakeConnection();
    subscribe(connection.res);
    connection.close();

    notifyOrdersChanged();

    expect(connection.write).not.toHaveBeenCalled();
  });
});
