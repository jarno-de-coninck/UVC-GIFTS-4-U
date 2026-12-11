/**
 * Receives messages from a RabbitMQ queue and passes them to a handler.
 *
 * @module messaging/consume
 */
import type { ChannelModel } from 'amqplib';

/** Called with the parsed message body. Resolves once the message is fully handled. */
export type MessageHandler = (message: unknown) => Promise<void>;

/**
 * How long a failed message waits before it is requeued, in milliseconds.
 * RabbitMQ delivers a requeued message again right away, so without this
 * wait the retry would only help when the problem is already gone.
 */
export const DEFAULT_RETRY_DELAY_MS = 2000;

/**
 * Starts consuming `queue` on a new channel of `connection`.
 *
 * A message is acknowledged (removed from the queue) only after `handler`
 * resolves, so nothing is lost when PRINTZ stops halfway: RabbitMQ delivers it
 * again after a restart, and the handler ignores what was already saved.
 *
 * A message that is not JSON is dropped right away, because it would fail
 * again on every retry. When the handler fails, for example because the
 * database is briefly unavailable, the message is requeued once after
 * `retryDelayMs`, so the problem has time to pass; when it fails again on
 * that redelivery it is dropped, so it can never loop. The queue waits
 * meanwhile, because PRINTZ handles one message at a time. An invalid message
 * never gets here: the handler logs it and resolves, so it is acknowledged.
 *
 * Call on every (re)connect: a channel closes together with its connection.
 *
 * @param connection - An open connection to the broker.
 * @param queue - The queue to consume, from messaging/topology.
 * @param handler - Handles one message at a time.
 * @param retryDelayMs - Wait before a failed message is requeued; tests pass a shorter one.
 */
export async function consume(
  connection: ChannelModel,
  queue: string,
  handler: MessageHandler,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
): Promise<void> {
  const channel = await connection.createChannel();
  // One unacknowledged message at a time, so print jobs are saved in the order they arrive
  await channel.prefetch(1);

  await channel.consume(queue, async (msg) => {
    // RabbitMQ sends null when the consumer is cancelled, e.g. the queue was deleted
    if (!msg) return;

    let body: unknown;
    try {
      body = JSON.parse(msg.content.toString());
    } catch (error) {
      console.error(`Could not read a message from ${queue}, dropping it:`, error instanceof Error ? error.message : error);
      channel.nack(msg, false, false);
      return;
    }

    try {
      await handler(body);
      channel.ack(msg);
    } catch (error) {
      // redelivered is set by RabbitMQ when the message was delivered before, so it is retried only once
      const retry = !msg.fields.redelivered;
      console.error(
        `Could not handle a message from ${queue}, ${retry ? `requeueing it once in ${retryDelayMs} ms` : 'dropping it after a retry'}:`,
        error instanceof Error ? error.message : error,
      );
      if (retry) await new Promise((resolve) => setTimeout(resolve, retryDelayMs));

      try {
        channel.nack(msg, false, retry);
      } catch {
        // The channel closed while waiting; RabbitMQ delivers the unacknowledged message again after the reconnect
      }
    }
  });

  console.log(`Consuming ${queue}`);
}
