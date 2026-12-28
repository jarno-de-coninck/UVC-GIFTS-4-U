/**
 * Sends PRINTZ events to RabbitMQ over one confirm channel that is reopened on every (re)connect.
 *
 * @module messaging/ChannelSender
 */
import type { ChannelModel, ConfirmChannel } from 'amqplib';
import type { MessageSender } from './EventPublisher.js';
import type { PrintzEvent } from './schemas.js';

/**
 * The {@link MessageSender} used in production.
 *
 * Uses a confirm channel: `send()` only resolves once RabbitMQ confirms it has
 * the message. While there is no open channel, or when the broker does not
 * confirm, `send()` rejects, so the caller knows the event was not sent and
 * can try again later.
 */
export class ChannelSender implements MessageSender {
  private channel: ConfirmChannel | null = null;

  /**
   * Opens the channel to publish on. Call on every (re)connect: a channel
   * closes together with its connection.
   *
   * @param connection - An open connection to the broker.
   */
  async open(connection: ChannelModel): Promise<void> {
    const channel = await connection.createConfirmChannel();
    channel.on('close', () => {
      this.channel = null;
    });
    this.channel = channel;
  }

  /**
   * Publishes the event as persistent JSON, so it survives a broker restart
   * once it is in a durable queue, and waits for RabbitMQ to confirm it.
   *
   * @throws When there is no open channel, e.g. while RabbitMQ is down, or
   * when RabbitMQ rejects the message or the channel closes before the confirm.
   */
  async send(exchange: string, routingKey: string, message: PrintzEvent): Promise<void> {
    const channel = this.channel;
    if (!channel) {
      throw new Error('No open RabbitMQ channel');
    }

    await new Promise<void>((resolve, reject) => {
      channel.publish(
        exchange,
        routingKey,
        Buffer.from(JSON.stringify(message)),
        { persistent: true, contentType: 'application/json', messageId: message.event_id },
        // amqplib calls this with an error on a nack, or when the channel closes before the confirm
        (error) => (error ? reject(error instanceof Error ? error : new Error(String(error))) : resolve()),
      );
    });
  }
}
