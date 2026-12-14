/**
 * Sends the saved outbox messages to RabbitMQ (products/api-message-design.md, Reliability: Outbox).
 *
 * @module lib/outbox
 */
import { prisma } from './prisma.js';

/** How often the background job looks for unsent messages. */
export const OUTBOX_INTERVAL_MS = 1000;

/**
 * Sends one message to the events exchange, with the event type as routing key.
 * Returns false when RabbitMQ can't take it right now, like amqplib's `channel.publish`.
 */
export type Publish = (routingKey: string, content: Buffer) => boolean;

/**
 * Sends every unsent outbox message in its envelope, oldest first, and marks it as sent.
 * Stops at the first message RabbitMQ doesn't take, so the order stays the same; the rest goes on the next run.
 *
 * @param publish - Sends one message.
 * @returns How many messages were sent.
 */
export async function publishOutbox(publish: Publish): Promise<number> {
  const unsent = await prisma.outboxEvent.findMany({
    where: { publishedAt: null },
    orderBy: [{ createdAt: 'asc' }, { eventId: 'asc' }],
  });
  let sent = 0;
  for (const row of unsent) {
    // The envelope of products/api-message-design.md
    const envelope = {
      event_id: row.eventId,
      event_type: row.eventType,
      event_version: 1,
      occurred_at: row.createdAt.toISOString(),
      producer: 'CONTROL_TOWER',
      correlation_id: row.correlationId,
      data: row.payload,
    };
    if (!publish(row.eventType, Buffer.from(JSON.stringify(envelope)))) break;
    await prisma.outboxEvent.update({ where: { eventId: row.eventId }, data: { publishedAt: new Date() } });
    sent++;
  }
  return sent;
}

/**
 * Runs {@link publishOutbox} every {@link OUTBOX_INTERVAL_MS}, so a message saved while RabbitMQ was down is sent once it is back.
 * A run that fails is tried again on the next one.
 *
 * @param publish - Sends one message.
 * @returns A function that stops the background job.
 */
export function startOutbox(publish: Publish): () => void {
  let running = false;
  const timer = setInterval(async () => {
    // A slow run is still busy: skip, so no message is sent twice
    if (running) return;
    running = true;
    try {
      await publishOutbox(publish);
    } catch (error) {
      console.error('Could not send the outbox, trying again:', error);
    } finally {
      running = false;
    }
  }, OUTBOX_INTERVAL_MS);
  return () => clearInterval(timer);
}
