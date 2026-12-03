/**
 * Entry point for the warehouse-service.
 *
 * Loads environment variables, starts the HTTP server first so `/health`
 * responds standalone, and then connects the order consumer to RabbitMQ.
 *
 * @module server
 */
// Must be the first import: other modules read process.env when they are loaded
import 'dotenv/config';
import { app } from './app.js';
import { orderConsumer } from './consumers/index.js';
import { startConsumerSafely } from './lib/startup.js';

const PORT = process.env.PORT || 4003;
const NODE_ENV = process.env.NODE_ENV || 'development';

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Environment: ${NODE_ENV}`);
});

void startConsumerSafely(orderConsumer);
