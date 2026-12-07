/**
 * Unit tests for {@link EventPublisher} (US-HK-14 AC2).
 *
 * A fake sender records what would be sent to RabbitMQ.
 *
 * @module tests/messaging/EventPublisher
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { restockConfirmed } from './fixtures.js';

let sender: { send: jest.Mock<MessageSender['send']> };
let publisher: EventPublisher;
let errorLog: jest.SpiedFunction<typeof console.error>;

beforeEach(() => {
  sender = { send: jest.fn<MessageSender['send']>(async () => {}) };
  publisher = new EventPublisher(sender);
  errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('EventPublisher', () => {
  it('sends a valid event to gifts4u.events with its event_type as routing key', async () => {
    const event = restockConfirmed();

    const sent = await publisher.publish(event);

    expect(sent).toBe(true);
    expect(sender.send).toHaveBeenCalledWith('gifts4u.events', 'restock.confirmed', event);
  });

  it('does not send an event that breaks the contract', async () => {
    const event = restockConfirmed();
    event.data.quantity_ordered = 0;

    const sent = await publisher.publish(event);

    expect(sent).toBe(false);
    expect(sender.send).not.toHaveBeenCalled();
  });

  it('logs the event type and the wrong field of a rejected event', async () => {
    const event = restockConfirmed();
    event.data.quantity_ordered = 0;

    await publisher.publish(event);

    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog.mock.calls[0]?.[0]).toContain('restock.confirmed');
    expect(errorLog.mock.calls[0]?.[0]).toContain('quantity_ordered');
  });

  it('does not crash on something that is not an event at all', async () => {
    expect(await publisher.publish(null)).toBe(false);
    expect(await publisher.publish('restock.confirmed')).toBe(false);
    expect(sender.send).not.toHaveBeenCalled();
  });

  it('rejects when the sender could not send the event', async () => {
    sender.send.mockRejectedValue(new Error('channel closed'));

    await expect(publisher.publish(restockConfirmed())).rejects.toThrow('channel closed');
  });
});
