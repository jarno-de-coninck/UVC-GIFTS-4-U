/**
 * Entry point for the hk-export-service.
 *
 * Loads environment variables, starts the HTTP server and then connects to
 * RabbitMQ in the background, so /health responds while the broker is not
 * reachable yet. The service needs no other services to start.
 *
 * @module server
 */
// Must be the first import: other modules read process.env when they are loaded
import 'dotenv/config';
import { app } from './app.js';
import { rabbitMQConnection } from './lib/rabbitmq.js';

const PORT = process.env.PORT || 4006;
const NODE_ENV = process.env.NODE_ENV || 'development';

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Environment: ${NODE_ENV}`);
});

void rabbitMQConnection.connect();
