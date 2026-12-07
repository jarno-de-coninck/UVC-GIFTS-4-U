import type { ChannelModel, ConsumeMessage } from 'amqplib';

export type QueueMessageHandler = (message: unknown) => Promise<void> | void;

export async function consumeQueue(
  connection: ChannelModel,
  queue: string,
  handler: QueueMessageHandler,
): Promise<void> {
  const channel = await connection.createChannel();

  await channel.consume(queue, async (msg: ConsumeMessage | null) => {
    if (!msg) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(msg.content.toString());
    } catch (error) {
      console.error(`Invalid JSON on queue "${queue}", rejecting message:`, error);
      channel.nack(msg, false, false);
      return;
    }

    try {
      await handler(parsed);
      channel.ack(msg);
    } catch (error) {
      console.error(`Failed to handle message on queue "${queue}", rejecting:`, error);
      channel.nack(msg, false, false);
    }
  });
}
