import type { ChannelModel } from 'amqplib';
import { RabbitMQConnection } from './RabbitMQConnection.js';
import { prisma } from './prisma.js';
import { ChannelSender } from '../messaging/ChannelSender.js';
import { EventPublisher } from '../messaging/EventPublisher.js';
import { consumeQueue } from '../messaging/consume.js';
import {
  WAREHOUSE_COMMANDS_QUEUE,
  WAREHOUSE_ORDERS_QUEUE,
  declareTopology,
} from '../messaging/topology.js';
import { CommandConsumer, OrderConsumer } from '../consumers/index.js';

const rabbitMqUrl = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';

const channelSender = new ChannelSender();
export const eventPublisher = new EventPublisher(channelSender);
const orderConsumer = new OrderConsumer(prisma);
const commandConsumer = new CommandConsumer(prisma);

async function setupMessaging(connection: ChannelModel): Promise<void> {
  await declareTopology(connection);
  await channelSender.open(connection);
  await consumeQueue(connection, WAREHOUSE_ORDERS_QUEUE, async (message) => {
    await orderConsumer.handle(message);
  });
  await consumeQueue(connection, WAREHOUSE_COMMANDS_QUEUE, async (message) => {
    await commandConsumer.handle(message);
  });
}

export const rabbitMQConnection = new RabbitMQConnection(rabbitMqUrl, {
  onConnect: setupMessaging,
});
