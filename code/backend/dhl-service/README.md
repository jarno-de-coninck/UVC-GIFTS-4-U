# dhl-service

The service for DHL, the transport company of GIFTS-4-U. It will receive transport requests for every leg (Hong Kong → warehouse, warehouse → PRINTZ, PRINTZ → customer and returns from the customer), register each shipment with a tracking number and a van estimate, and publish every status change as an event. See the DHL section of [products/api-specification.md](../../../products/api-specification.md) for the planned endpoints and events, and the use case [Deliver shipment](../../../products/use-cases/deliver-shipment.md) for the full flow.

> For now the service has a health endpoint, a RabbitMQ connection with its exchange and queues, its own database and a Docker setup. Receiving transport requests and the shipment endpoints are added in later issues.

## Quick Start

### Prerequisites

- Node.js 24 (current LTS)
- npm
- RabbitMQ, for example `docker compose up rabbitmq` in `code/backend`. The service also starts without it, see [Startup and RabbitMQ](#startup-and-rabbitmq)

### Installation

```bash
# Create your local environment file
cp .env.example .env

npm install            # also generates the Prisma client
npm run prisma:migrate # creates data/database.sqlite with the tables and the van capacity table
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

On every start, `entrypoint.sh` runs `prisma migrate deploy` before the server starts. The database lives in the named volume `dhl-data`, so it survives restarts; `docker compose down -v` removes it.

---

## Project Structure

```text
src/
├── app.ts                  # Express app with /health, kept separate so tests can import it
├── server.ts               # Loads .env, starts the HTTP server, then connects to RabbitMQ
├── generated/prisma/      # Generated Prisma client (git-ignored, created by npm install)
├── lib/
│   ├── prisma.ts               # The Prisma client for the DHL database
│   ├── RabbitMQConnection.ts   # Connection that retries with backoff and reconnects when lost
│   └── rabbitmq.ts             # The shared connection instance, declares the topology on connect
└── messaging/
    └── topology.ts         # All exchange, queue and routing key names, and declareTopology()
prisma/
├── schema.prisma           # DHL database schema (DHL ERD)
└── migrations/             # SQL migrations, applied with prisma migrate
data/                       # Local SQLite database (git-ignored)
tests/
├── app.test.ts             # Jest + supertest tests for the app
├── helpers/
│   └── testDatabase.ts     # Creates a fresh, migrated SQLite file per test file
├── noHttpClients.test.ts   # Fails when an HTTP client is added to package.json or used in src (DHL-TR004)
├── lib/
│   ├── ownDatabase.test.ts         # DHL only uses its own database
│   ├── prisma.test.ts              # Migrations create the DHL tables and van capacities
│   └── RabbitMQConnection.test.ts  # Retry, reconnect and onConnect tests with a fake broker
└── messaging/
    └── topology.test.ts    # Declare tests with a mocked channel

entrypoint.sh               # Docker start: runs the migrations, then the server
prisma.config.ts            # Prisma config (schema, migrations, DATABASE_URL)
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

## Database

DHL has its own SQLite database (US-DHL-16), managed with Prisma. No other service connects to it: they get DHL's data through its API and events. The only connection is in [src/lib/prisma.ts](src/lib/prisma.ts), and `tests/lib/ownDatabase.test.ts` fails when another file opens a database or the `dhl-data` volume is shared. The tables follow the DHL ERD ([products/erd.md](../../../products/erd.md#dhl)):

| Table | Contents |
| --- | --- |
| `shipment` | One row per shipment, with a unique `tracking_number`, the `leg`, the `reference_type` and `reference_id` (order, restock order or return), the addresses, weight, volume, `status` and `expected_delivery_date`. A re-delivery is a new row with `is_redelivery` true |
| `shipment_event` | The history of a shipment: one row per status change. For `DELAYED` and `FAILED` it also has the exception type, problem dimension, reason and, for a delay, the revised delivery date |
| `van_capacity` | Van types with their max weight and volume, used for the van estimate (DHL-FR003) |
| `outbox_event` | Events waiting to be published to RabbitMQ (outbox pattern), so none are lost when the broker is down. Same table as hk-export-service and warehouse-service |

The status of a shipment is `REGISTERED`, `PICKED_UP`, `IN_TRANSIT`, `DELIVERED`, `DELAYED` or `FAILED` (API specification).

The van capacity table is reference data, not demo data: DHL cannot register a shipment without it. That is why the `seed_van_capacity` migration fills it, so every DHL database has it, also in tests and Docker:

| Van type | Max weight | Max volume |
| --- | --- | --- |
| `SMALL_VAN` | 750 kg | 3,500,000 cm³ (3.5 m³) |
| `MEDIUM_VAN` | 1,200 kg | 8,000,000 cm³ (8 m³) |
| `LARGE_VAN` | 1,500 kg | 14,000,000 cm³ (14 m³) |

To change the vans, add a new migration instead of editing this one. After changing `prisma/schema.prisma`, create a new migration with `npm run prisma:migrate -- --name <short-description>`.

---

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Always returns `200` while the service runs, with `{ "status": "ok", "service": "dhl-service", "environment": "development", "broker": "connected" }`. `broker` is `"disconnected"` while DHL is (re)connecting to RabbitMQ |

---

## Environment Variables

Configuration is read from a `.env` file in the service folder, loaded via `import 'dotenv/config'` as the very first import in `src/server.ts`. `.env` is git-ignored, so each developer keeps their own copy. Create it from the committed template:

```bash
cp .env.example .env
```

| Variable | Description | Default if unset |
| --- | --- | --- |
| `DATABASE_URL` | SQLite file of the DHL database | `file:./data/database.sqlite` |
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
npm run prisma:migrate  # Create and apply a migration after a schema change
npm run prisma:studio   # Browse the database in the browser
```

---

## License

MIT
