/**
 * Receives messages from a RabbitMQ queue and passes them to a handler.
 *
 * @module messaging/consume
 */
import type { ChannelModel } from 'amqplib';

/** Called with the parsed message body. Resolves once the message is fully handled. */
export type MessageHandler = (message: unknown) => Promise<void>;

/**
 * Starts consuming `queue` on a new channel of `connection`.
 *
 * A message is acknowledged (removed from the queue) only after `handler` resolves, so no stock
 * change is lost when the webshop stops halfway. When parsing or the handler fails, the message is
 * rejected without requeueing: a failure almost always means the message itself is wrong, and
 * requeueing it would retry it forever. The next stock change of that SKU corrects the stock anyway.
 *
 * Call on every (re)connect: a channel closes together with its connection.
 *
 * @param connection - An open connection to the broker.
 * @param queue - The queue to consume, from messaging/topology.
 * @param handler - Handles one message at a time.
 */
export async function consume(connection: ChannelModel, queue: string, handler: MessageHandler): Promise<void> {
  const channel = await connection.createChannel();
  // One unacknowledged message at a time, so stock changes are applied in the order they arrive
  await channel.prefetch(1);

  await channel.consume(queue, async (msg) => {
    // RabbitMQ sends null when the consumer is cancelled, e.g. the queue was deleted
    if (!msg) return;

    try {
      await handler(JSON.parse(msg.content.toString()));
      channel.ack(msg);
    } catch (error) {
      console.error(`Could not handle a message from ${queue}, dropping it:`, error instanceof Error ? error.message : error);
      channel.nack(msg, false, false);
    }
  });

  console.log(`Consuming ${queue}`);
}
