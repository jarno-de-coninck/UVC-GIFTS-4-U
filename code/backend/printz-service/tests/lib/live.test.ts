/**
 * Unit tests for the live updates in `lib/live.ts`, with fake connections.
 *
 * @module tests/lib/live
 */
import { describe, it, expect } from '@jest/globals';
import { subscribe, notifyPrintJobsChanged } from '../../src/lib/live.js';
import { fakeConnection } from '../helpers/connection.js';

/** Tests for US-PZ-08 AC3: every open print queue page hears that print jobs changed. */
describe('live updates', () => {
  it('opens an event stream for a new page', () => {
    const connection = fakeConnection();

    subscribe(connection.res);

    expect(connection.res.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({ 'Content-Type': 'text/event-stream' }));
    expect(connection.res.flushHeaders).toHaveBeenCalled();
    connection.close();
  });

  it('sends a message to every open page when print jobs change', () => {
    const first = fakeConnection();
    const second = fakeConnection();
    subscribe(first.res);
    subscribe(second.res);

    notifyPrintJobsChanged();

    expect(first.write).toHaveBeenCalledWith('data: print-jobs-changed\n\n');
    expect(second.write).toHaveBeenCalledWith('data: print-jobs-changed\n\n');
    first.close();
    second.close();
  });

  it('stops sending to a page that was closed', () => {
    const connection = fakeConnection();
    subscribe(connection.res);
    connection.close();

    notifyPrintJobsChanged();

    expect(connection.write).not.toHaveBeenCalled();
  });
});
