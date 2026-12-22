import 'dotenv/config';
import { app } from './app.js';
import { prisma } from './lib/prisma.js';
import { eventPublisher, rabbitMQConnection } from './lib/rabbitmq.js';
import { OutboxRelay } from './messaging/OutboxRelay.js';
import { startPhysicalStoreSimulation } from './services/physicalStoreService.js';

const PORT = process.env.PORT || 4003;
const NODE_ENV = process.env.NODE_ENV || 'development';

const outboxRelay = new OutboxRelay(prisma, eventPublisher);

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Environment: ${NODE_ENV}`);
});

void rabbitMQConnection.connect();
outboxRelay.start();
startPhysicalStoreSimulation(prisma);
