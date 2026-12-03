import { describe, it, expect, jest } from '@jest/globals';
import { startConsumerSafely } from '../../src/lib/startup.js';

describe('startConsumerSafely', () => {
  it('returns true when the consumer connects cleanly', async () => {
    const consumer = { start: jest.fn<() => Promise<void>>().mockResolvedValue(undefined) };
    const logger = { warn: jest.fn() };

    const connected = await startConsumerSafely(consumer, logger);

    expect(connected).toBe(true);
    expect(consumer.start).toHaveBeenCalledTimes(1);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('logs a warning and returns false instead of crashing when RabbitMQ is down', async () => {
    const consumer = {
      start: jest.fn<() => Promise<void>>().mockRejectedValue(new Error('ECONNREFUSED')),
    };
    const logger = { warn: jest.fn() };

    const connected = await startConsumerSafely(consumer, logger);

    expect(connected).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('ECONNREFUSED'));
  });
});
