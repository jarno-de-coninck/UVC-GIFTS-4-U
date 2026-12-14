import type { ChannelModel, ConfirmChannel } from 'amqplib';
import type { MessageSender } from './EventPublisher.js';
import type { WarehouseEvent } from './schemas.js';

export class ChannelSender implements MessageSender {
  private channel: ConfirmChannel | null = null;

  async open(connection: ChannelModel): Promise<void> {
    const channel = await connection.createConfirmChannel();
    channel.on('close', () => {
      this.channel = null;
    });
    this.channel = channel;
  }

  async send(exchange: string, routingKey: string, message: WarehouseEvent): Promise<void> {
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
        (error) =>
          error ? reject(error instanceof Error ? error : new Error(String(error))) : resolve(),
      );
    });
  }
}
