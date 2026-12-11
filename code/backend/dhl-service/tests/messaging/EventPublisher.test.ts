/**
 * Unit tests for {@link EventPublisher}.
 *
 * A fake sender records what would be sent to RabbitMQ.
 *
 * @module tests/messaging/EventPublisher
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { shipmentRegistered } from './fixtures.js';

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
    const event = shipmentRegistered();

    const sent = await publisher.publish(event);

    expect(sent).toBe(true);
    expect(sender.send).toHaveBeenCalledWith('gifts4u.events', 'shipment.registered', event);
  });

  it('does not send an event that breaks the contract', async () => {
    const event = shipmentRegistered();
    event.data.van_count = 0;

    const sent = await publisher.publish(event);

    expect(sent).toBe(false);
    expect(sender.send).not.toHaveBeenCalled();
  });

  it('logs the event type and the wrong field of a rejected event', async () => {
    const event = shipmentRegistered();
    event.data.van_count = 0;

    await publisher.publish(event);

    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog.mock.calls[0]?.[0]).toContain('shipment.registered');
    expect(errorLog.mock.calls[0]?.[0]).toContain('van_count');
  });

  it('does not crash on something that is not an event at all', async () => {
    expect(await publisher.publish(null)).toBe(false);
    expect(await publisher.publish('shipment.registered')).toBe(false);
    expect(sender.send).not.toHaveBeenCalled();
  });

  it('rejects when the sender could not send the event', async () => {
    sender.send.mockRejectedValue(new Error('channel closed'));

    await expect(publisher.publish(shipmentRegistered())).rejects.toThrow('channel closed');
  });
});
