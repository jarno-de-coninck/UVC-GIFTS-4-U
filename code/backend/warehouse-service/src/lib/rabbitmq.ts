import type { ChannelModel } from 'amqplib';
import { RabbitMQConnection } from './RabbitMQConnection.js';
import { prisma } from './prisma.js';
import { ChannelSender } from '../messaging/ChannelSender.js';
import { EventPublisher } from '../messaging/EventPublisher.js';
import { consumeQueue } from '../messaging/consume.js';
import {
  WAREHOUSE_COMMANDS_QUEUE,
  WAREHOUSE_ORDERS_QUEUE,
  WAREHOUSE_RESTOCKS_QUEUE,
  WAREHOUSE_RETURNS_QUEUE,
  WAREHOUSE_SHIPMENTS_QUEUE,
  declareTopology,
} from '../messaging/topology.js';
import {
  CommandConsumer,
  OrderConsumer,
  RestockConsumer,
  ReturnConsumer,
  ShipmentConsumer,
} from '../consumers/index.js';

const rabbitMqUrl = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';

const channelSender = new ChannelSender();
export const eventPublisher = new EventPublisher(channelSender);
const orderConsumer = new OrderConsumer(prisma);
const commandConsumer = new CommandConsumer(prisma);
const restockConsumer = new RestockConsumer(prisma);
const shipmentConsumer = new ShipmentConsumer(prisma);
const returnConsumer = new ReturnConsumer(prisma);

async function setupMessaging(connection: ChannelModel): Promise<void> {
  await declareTopology(connection);
  await channelSender.open(connection);
  await consumeQueue(connection, WAREHOUSE_ORDERS_QUEUE, async (message) => {
    await orderConsumer.handle(message);
  });
  await consumeQueue(connection, WAREHOUSE_COMMANDS_QUEUE, async (message) => {
    await commandConsumer.handle(message);
  });
  await consumeQueue(connection, WAREHOUSE_RESTOCKS_QUEUE, async (message) => {
    await restockConsumer.handle(message);
  });
  await consumeQueue(connection, WAREHOUSE_RETURNS_QUEUE, async (message) => {
    await returnConsumer.handle(message);
  });
  await consumeQueue(connection, WAREHOUSE_SHIPMENTS_QUEUE, async (message) => {
    await shipmentConsumer.handle(message);
    await returnConsumer.handleShipmentDelivered(message);
  });
}

export const rabbitMQConnection = new RabbitMQConnection(rabbitMqUrl, {
  onConnect: setupMessaging,
});
