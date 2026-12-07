/**
 * Sends HK events to RabbitMQ over one channel that is reopened on every (re)connect.
 *
 * @module messaging/ChannelSender
 */
import type { Channel, ChannelModel } from 'amqplib';
import type { MessageSender } from './EventPublisher.js';
import type { HkEvent } from './schemas.js';

/**
 * The {@link MessageSender} used in production.
 *
 * `open()` runs on every connect. While there is no open channel, `send()`
 * throws, so the caller knows the event was not sent and can try again later.
 */
export class ChannelSender implements MessageSender {
  private channel: Channel | null = null;

  /**
   * Opens the channel to publish on. Call on every (re)connect: a channel
   * closes together with its connection.
   *
   * @param connection - An open connection to the broker.
   */
  async open(connection: ChannelModel): Promise<void> {
    const channel = await connection.createChannel();
    channel.on('close', () => {
      this.channel = null;
    });
    this.channel = channel;
  }

  /**
   * Publishes the event as persistent JSON, so it survives a broker restart
   * once it is in a durable queue.
   *
   * @throws When there is no open channel, e.g. while RabbitMQ is down.
   */
  send(exchange: string, routingKey: string, message: HkEvent): void {
    if (!this.channel) {
      throw new Error('No open RabbitMQ channel');
    }

    this.channel.publish(exchange, routingKey, Buffer.from(JSON.stringify(message)), {
      persistent: true,
      contentType: 'application/json',
      messageId: message.event_id,
    });
  }
}
