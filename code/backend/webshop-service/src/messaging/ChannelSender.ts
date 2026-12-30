/**
 * Sends messages over the open RabbitMQ connection.
 *
 * @module messaging/ChannelSender
 */
import type { ChannelModel, ConfirmChannel } from 'amqplib';
import type { MessageSender } from './EventPublisher.js';
import type { OrderReceivedEvent } from './schemas.js';

/** Sends on a confirm channel, so a message only counts as sent once RabbitMQ has confirmed it. */
export class ChannelSender implements MessageSender {
  private channel: ConfirmChannel | null = null;

  /** Opens the channel to publish on. Runs on every (re)connect. */
  async open(connection: ChannelModel): Promise<void> {
    const channel = await connection.createConfirmChannel();
    // Without a listener an error on the channel would stop the whole service
    channel.on('error', (error: Error) => console.error('RabbitMQ channel error:', error.message));
    channel.on('close', () => {
      if (this.channel === channel) this.channel = null;
    });
    this.channel = channel;
  }

  /** @throws When there is no open channel, or RabbitMQ did not confirm the message. */
  async send(exchange: string, routingKey: string, message: OrderReceivedEvent): Promise<void> {
    const channel = this.channel;
    if (!channel) throw new Error('No open RabbitMQ channel');

    await new Promise<void>((resolve, reject) => {
      channel.publish(
        exchange,
        routingKey,
        Buffer.from(JSON.stringify(message)),
        { persistent: true, contentType: 'application/json', messageId: message.event_id },
        (error) => (error ? reject(error instanceof Error ? error : new Error(String(error))) : resolve()),
      );
    });
  }
}
