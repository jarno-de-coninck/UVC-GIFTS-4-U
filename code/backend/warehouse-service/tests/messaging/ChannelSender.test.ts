import { EventEmitter } from 'node:events';
import { describe, it, expect, jest } from '@jest/globals';
import type { ChannelModel } from 'amqplib';
import { ChannelSender } from '../../src/messaging/ChannelSender.js';
import type { WarehouseEvent } from '../../src/messaging/schemas.js';

const RESTOCK_ID = 'b2c3d4e5-1f4c-4d55-8a8e-0e8c6b2f9d22';

const sampleEvent: WarehouseEvent = {
  event_id: '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11',
  event_type: 'restock.ordered',
  event_version: 1,
  occurred_at: '2026-12-07T14:00:00Z',
  producer: 'WAREHOUSE',
  correlation_id: RESTOCK_ID,
  data: {
    restock_order_id: RESTOCK_ID,
    sku: 'MUG-WHT-330ML-001',
    quantity_ordered: 50,
    trigger_type: 'AUTOMATIC',
    requested_delivery_date: '2026-12-21T14:00:00Z',
  },
};

function createMockConfirmConnection(confirmError: Error | null = null) {
  const emitter = new EventEmitter();
  const publish = jest.fn(
    (
      _exchange: string,
      _routingKey: string,
      _content: Buffer,
      _options: unknown,
      callback: (err: Error | null) => void,
    ) => {
      callback(confirmError);
      return true;
    },
  );
  const channel = Object.assign(emitter, { publish });
  const connection = {
    createConfirmChannel: jest.fn(async () => channel),
  } as unknown as ChannelModel;

  return { connection, channel, publish };
}

describe('ChannelSender', () => {
  it('throws if send is called before a channel is opened', async () => {
    const sender = new ChannelSender();

    await expect(sender.send('gifts4u.events', 'restock.ordered', sampleEvent)).rejects.toThrow(
      'No open RabbitMQ channel',
    );
  });

  it('publishes persistent JSON to the confirm channel', async () => {
    const { connection, publish } = createMockConfirmConnection();
    const sender = new ChannelSender();
    await sender.open(connection);

    await sender.send('gifts4u.events', 'restock.ordered', sampleEvent);

    expect(publish).toHaveBeenCalledWith(
      'gifts4u.events',
      'restock.ordered',
      Buffer.from(JSON.stringify(sampleEvent)),
      { persistent: true, contentType: 'application/json', messageId: sampleEvent.event_id },
      expect.any(Function),
    );
  });

  it('rejects when RabbitMQ nacks the message', async () => {
    const { connection } = createMockConfirmConnection(new Error('nack'));
    const sender = new ChannelSender();
    await sender.open(connection);

    await expect(sender.send('gifts4u.events', 'restock.ordered', sampleEvent)).rejects.toThrow(
      'nack',
    );
  });

  it('clears the channel when it closes', async () => {
    const { connection, channel } = createMockConfirmConnection();
    const sender = new ChannelSender();
    await sender.open(connection);

    channel.emit('close');

    await expect(sender.send('gifts4u.events', 'restock.ordered', sampleEvent)).rejects.toThrow(
      'No open RabbitMQ channel',
    );
  });
});
