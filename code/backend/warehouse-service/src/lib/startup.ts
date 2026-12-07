/**
 * Helpers for starting the warehouse-service without failing when optional
 * external dependencies (such as RabbitMQ in local standalone mode) are down.
 *
 * @module lib/startup
 */
export interface StartableConsumer {
  start(): Promise<void>;
}

/**
 * Starts a message consumer and catches broker connection failures so the HTTP
 * server can still run standalone and serve `/health`.
 */
export async function startConsumerSafely(
  consumer: StartableConsumer,
  logger: Pick<Console, 'warn'> = console,
): Promise<boolean> {
  try {
    await consumer.start();
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(`RabbitMQ unavailable at startup (${message}); running HTTP server standalone`);
    return false;
  }
}
