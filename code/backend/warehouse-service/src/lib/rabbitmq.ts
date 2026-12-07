import type { ChannelModel } from 'amqplib';
import { RabbitMQConnection } from './RabbitMQConnection.js';
import { consumeQueue } from '../messaging/consume.js';
import { WAREHOUSE_ORDERS_QUEUE, declareTopology } from '../messaging/topology.js';
import { orderConsumer } from '../consumers/index.js';

const rabbitMqUrl = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';

async function setupMessaging(connection: ChannelModel): Promise<void> {
  await declareTopology(connection);
  await consumeQueue(connection, WAREHOUSE_ORDERS_QUEUE, (message) => orderConsumer.handle(message));
}

export const rabbitMQConnection = new RabbitMQConnection(rabbitMqUrl, {
  onConnect: setupMessaging,
});
