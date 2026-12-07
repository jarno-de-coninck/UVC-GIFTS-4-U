import { describe, it, expect, jest, afterEach } from '@jest/globals';
import { OrderConsumer } from '../../src/consumers/OrderConsumer.js';

describe('OrderConsumer', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('logs the received order message', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const consumer = new OrderConsumer();
    const order = { order_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21', sku: 'MUG-001' };

    consumer.handle(order);

    expect(logSpy).toHaveBeenCalledWith('Received order:', order);
  });
});
