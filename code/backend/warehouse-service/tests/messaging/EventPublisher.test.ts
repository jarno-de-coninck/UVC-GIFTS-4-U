import { describe, it, expect, jest } from '@jest/globals';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { EXCHANGE } from '../../src/messaging/topology.js';

const RESTOCK_ID = 'b2c3d4e5-1f4c-4d55-8a8e-0e8c6b2f9d22';

const validRestockOrdered = {
  event_id: '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11',
  event_type: 'restock.ordered' as const,
  event_version: 1 as const,
  occurred_at: '2026-12-07T14:00:00Z',
  producer: 'WAREHOUSE' as const,
  correlation_id: RESTOCK_ID,
  data: {
    restock_order_id: RESTOCK_ID,
    sku: 'MUG-WHT-330ML-001',
    quantity_ordered: 100,
    trigger_type: 'AUTOMATIC' as const,
    requested_delivery_date: '2026-12-21T14:00:00Z',
  },
};

describe('EventPublisher', () => {
  it('publishes valid events to gifts4u.events using event_type as routing key', async () => {
    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const publisher = new EventPublisher(sender);

    const published = await publisher.publish(validRestockOrdered);

    expect(published).toBe(true);
    expect(sender.send).toHaveBeenCalledWith(EXCHANGE, 'restock.ordered', validRestockOrdered);
  });

  it('rejects invalid events without calling the sender', async () => {
    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const publisher = new EventPublisher(sender);

    const published = await publisher.publish({
      ...validRestockOrdered,
      data: { ...validRestockOrdered.data, quantity_ordered: 0 },
    });

    expect(published).toBe(false);
    expect(sender.send).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('rethrows when the sender fails to publish', async () => {
    const sender: MessageSender = {
      send: jest.fn(async () => {
        throw new Error('broker unavailable');
      }),
    };
    const publisher = new EventPublisher(sender);

    await expect(publisher.publish(validRestockOrdered)).rejects.toThrow('broker unavailable');
  });
});
