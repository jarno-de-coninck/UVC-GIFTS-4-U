/**
 * Receives messages from a RabbitMQ queue and passes them to a handler.
 *
 * @module messaging/consume
 */
import type { ChannelModel } from 'amqplib';

/** Called with the parsed message body. Resolves once the message is fully handled. */
export type MessageHandler = (message: unknown) => Promise<void>;

/** How long a failed message waits before it is requeued, in milliseconds. */
export const DEFAULT_RETRY_DELAY_MS = 2000;

/**
 * Starts consuming `queue` on a new channel of `connection`.
 *
 * Invalid JSON is dropped immediately. When the handler fails, the message
 * is requeued once after a short delay. If it fails again, it is dropped.
 *
 * @param connection - An open connection to the broker.
 * @param queue - The queue to consume.
 * @param handler - Handles one message at a time.
 * @param retryDelayMs - Wait before requeueing a failed message.
 */
export async function consume(
  connection: ChannelModel,
  queue: string,
  handler: MessageHandler,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
): Promise<void> {
  const channel = await connection.createChannel();

  await channel.prefetch(1);

  await channel.consume(queue, async (msg) => {
    if (!msg) return;

    let body: unknown;

    try {
      body = JSON.parse(msg.content.toString());
    } catch (error) {
      console.error(
        `Could not read a message from ${queue}, dropping it:`,
        error instanceof Error ? error.message : error,
      );
      channel.nack(msg, false, false);
      return;
    }

    try {
      await handler(body);
      channel.ack(msg);
    } catch (error) {
      const retry = !msg.fields.redelivered;

      console.error(
        `Could not handle a message from ${queue}, ${retry ? `requeueing it once in ${retryDelayMs} ms` : 'dropping it after a retry'}:`,
        error instanceof Error ? error.message : error,
      );

      if (retry) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }

      try {
        channel.nack(msg, false, retry);
      } catch {
        // The channel closed while waiting; RabbitMQ will redeliver the message.
      }
    }
  });

  console.log(`Consuming ${queue}`);
}