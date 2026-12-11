# dhl-service

The service for DHL, the transport company of GIFTS-4-U. It will receive transport requests for every leg (Hong Kong → warehouse, warehouse → PRINTZ, PRINTZ → customer and returns from the customer), register each shipment with a tracking number and a van estimate, and publish every status change as an event. See the DHL section of [products/api-specification.md](../../../products/api-specification.md) for the planned endpoints and events, and the use case [Deliver shipment](../../../products/use-cases/deliver-shipment.md) for the full flow.

> For now the service has a health endpoint, a RabbitMQ connection and a Docker setup. The exchanges and queues and the database are added in later issues.

## Quick Start

### Prerequisites

- Node.js 24 (current LTS)
- npm
- RabbitMQ, for example `docker compose up rabbitmq` in `code/backend`. The service also starts without it, see [Startup and RabbitMQ](#startup-and-rabbitmq)

### Installation

```bash
# Create your local environment file
cp .env.example .env

npm install
npm run dev
```

The service will be available at <http://localhost:4005>. Check it with `GET /health`.

### Build for Production

```bash
npm run build
npm start
```

### Docker

From `code/backend`, start DHL together with only the services it depends on (RabbitMQ):

```bash
docker compose up --build dhl-service
```

The `Dockerfile` is a multi-stage build on `node:24-bookworm-slim`, the same as the other services; the final image only contains the compiled `dist/` and production `node_modules`. In Docker Compose, `RABBITMQ_URL` points to the `rabbitmq` service name instead of `localhost`, because inside a container `localhost` is the container itself.

---

## Project Structure

```text
src/
├── app.ts                  # Express app with /health, kept separate so tests can import it
├── server.ts               # Loads .env, starts the HTTP server, then connects to RabbitMQ
├── lib/
│   ├── RabbitMQConnection.ts   # Connection that retries with backoff and reconnects when lost
│   └── rabbitmq.ts             # The shared connection instance, declares the topology on connect
└── messaging/
    └── topology.ts         # All exchange, queue and routing key names, and declareTopology()
tests/
├── app.test.ts             # Jest + supertest tests for the app
├── noHttpClients.test.ts   # Fails when an HTTP client is added to package.json or used in src (DHL-TR004)
├── lib/
│   └── RabbitMQConnection.test.ts  # Retry, reconnect and onConnect tests with a fake broker
└── messaging/
    └── topology.test.ts    # Declare tests with a mocked channel

tsconfig.json               # TypeScript config (ESM, NodeNext, src/ → dist/)
jest.config.js              # Jest config for ESM + TypeScript
eslint.config.js            # ESLint config, shared rules plus a DHL-only block that blocks HTTP clients
.env.example                # Template for your local .env
```

This service uses native ESM, so relative imports end in `.js` (TypeScript resolves `./app.js` to `app.ts`).

---

## Communication with other services

DHL only talks to other services through its own API and RabbitMQ. It has no HTTP client and never calls another service directly (US-DHL-17). This keeps DHL independent: it starts and keeps working when the warehouse, PRINTZ, HK Export or the webshop is down.

This is not only an agreement: lint and a test enforce it (DHL-TR004), so CI fails when someone adds an HTTP call anyway.

- `npm run lint` fails on importing `axios`, `node-fetch`, `undici`, `got`, `http`, `https`, `node:http` or `node:https`, and on using `fetch`. The rules are in the DHL-only block at the end of `eslint.config.js`.
- `tests/noHttpClients.test.ts` fails when one of those HTTP clients is added to `package.json`, or when a file in `src` imports one or calls `fetch`.

When you need data from another service, subscribe to its events on RabbitMQ instead.

### RabbitMQ topology

Following the RabbitMQ setup in the API Message Design ([products/api-message-design.md](../../../products/api-message-design.md#rabbitmq-setup)), all services share one `topic` exchange, `gifts4u.events`, with the `event_type` as routing key. Every service declares its own queues and only binds the messages it needs. All names live in [src/messaging/topology.ts](src/messaging/topology.ts).

| Direction | Routing key | Queue |
| --- | --- | --- |
| Receives from the Warehouse, PRINTZ, HK Export and the Webshop | `transport.requested` | `dhl.transport-requests` (durable) |
| Receives from the Control Tower | `shipment.redelivery.requested` | `dhl.redelivery-requests` (durable) |
| Publishes | `shipment.registered`, `shipment.picked_up`, `shipment.in_transit`, `shipment.delivered`, `shipment.delayed`, `shipment.failed` | None: each receiving service declares its own queue |

DHL declares the exchange, its queues and the bindings after every (re)connect. Declaring is safe to repeat: it only creates what is missing, so the topology comes back after RabbitMQ restarts without its data.

---

## Startup and RabbitMQ

DHL starts without any other service running (US-DHL-15). The HTTP server starts first, then the service connects to RabbitMQ in the background:

- When RabbitMQ is not reachable yet, DHL does not crash but retries with a growing wait: 1s, 2s, 4s, ... up to 30s between attempts.
- After connecting, DHL declares its exchange and queues (see [RabbitMQ topology](#rabbitmq-topology)). If that fails, the attempt counts as failed and DHL retries.
- When an open connection is lost, DHL starts reconnecting the same way.
- `/health` keeps responding the whole time and shows the connection in `broker`.

RabbitMQ can take around 30 seconds to start, so a few failed attempts in the log right after `docker compose up` are normal.

---

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Always returns `200` while the service runs, with `{ "status": "ok", "service": "dhl-service", "environment": "development", "broker": "connected" }`. `broker` is `"disconnected"` while DHL is (re)connecting to RabbitMQ |

The DHL frontend reaches these endpoints through the API gateway, under `/api/dhl` (for example `GET http://localhost:3000/api/dhl/health`), as US-DHL-17 asks. The gateway removes the `/api/dhl` prefix and also handles CORS, so DHL itself needs no CORS setup.

**Try it yourself.** From `code/backend`:

```bash
docker compose up --build -d dhl-service
docker compose up --build -d --no-deps api-gateway-service   # --no-deps: the gateway's other upstreams are not needed for DHL
curl http://localhost:3000/api/dhl/health
```

---

## Environment Variables

Configuration is read from a `.env` file in the service folder, loaded via `import 'dotenv/config'` as the very first import in `src/server.ts`. `.env` is git-ignored, so each developer keeps their own copy. Create it from the committed template:

```bash
cp .env.example .env
```

| Variable | Description | Default if unset |
| --- | --- | --- |
| `RABBITMQ_URL` | AMQP URL of the message broker | `amqp://guest:guest@localhost:5672` |
| `PORT` | Port the service listens on | `4005` |
| `NODE_ENV` | Runtime environment | `development` |

When you add a new variable, add it to `.env.example` too (with a safe placeholder value, never a real secret) so others know it exists.

---

## Available Scripts

```bash
npm run dev           # Start dev server with hot reload (tsx watch)
npm run build         # Compile TypeScript
npm start             # Run compiled build
npm run type-check    # TypeScript check of src/ and tests/ without building
npm test              # Run the Jest tests
npm run lint          # Run ESLint
```

---

## License

MIT
