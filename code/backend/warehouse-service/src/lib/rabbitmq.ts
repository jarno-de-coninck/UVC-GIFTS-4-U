import { RabbitMQConnection } from './RabbitMQConnection.js';
import { RabbitMQSubscriber } from './RabbitMQSubscriber.js';
import { declareTopology } from '../messaging/topology.js';

const rabbitMqUrl = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';

/** Shared reconnecting broker connection that declares warehouse topology on connect. */
export const rabbitMQConnection = new RabbitMQConnection(rabbitMqUrl, {
  onConnect: declareTopology,
});

/** Legacy subscriber kept for existing starter consumer tests. */
export const rabbitMQSubscriber = new RabbitMQSubscriber(rabbitMqUrl);
