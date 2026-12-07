import { RabbitMQConnection } from './RabbitMQConnection.js';
import { RabbitMQSubscriber } from './RabbitMQSubscriber.js';
import { declareTopology } from '../messaging/topology.js';

const rabbitMqUrl = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';

export const rabbitMQConnection = new RabbitMQConnection(rabbitMqUrl, {
  onConnect: declareTopology,
});

export const rabbitMQSubscriber = new RabbitMQSubscriber(rabbitMqUrl);
