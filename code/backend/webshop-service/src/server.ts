/**
 * Entry point for the webshop-service.
 *
 * Loads environment variables, starts the HTTP server and then connects to RabbitMQ in the
 * background. The catalogue is served from the webshop's own database, so the service does not
 * need RabbitMQ (or any other service) to start: until the broker is reachable the webshop shows
 * the stock it already has.
 *
 * @module server
 */
// Must be the first import: other modules read process.env when they are loaded
import 'dotenv/config';
import { app } from './app.js';
import { rabbitMQConnection } from './lib/consumerConnection.js';

const PORT = process.env.PORT || 4002;
const NODE_ENV = process.env.NODE_ENV || 'development';

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Environment: ${NODE_ENV}`);
});

// Receives the warehouse's stock changes; retries with backoff and reconnects by itself
void rabbitMQConnection.connect();
