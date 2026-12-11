# printz-service

The service for PRINTZ Middelburg, the print company that personalises the products. It will receive print orders from the warehouse, print B2B orders first, report every print step and request DHL transport to the customer when a product is ready. See the PRINTZ section of [products/api-specification.md](../../../products/api-specification.md) for the planned endpoints and events.

> For now the service has a health endpoint, a RabbitMQ connection and its own database, declares its exchange and queues, and runs in Docker. The print job features are added in later issues.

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
npm run prisma:migrate # creates data/database.sqlite with the tables
npm run prisma:seed    # gives the coming days a default print capacity
npm run dev
```

The service will be available at <http://localhost:4004>. Check it with `GET /health`.

### Build for Production

```bash
npm run build
npm start
```

### Docker

From `code/backend`, start PRINTZ together with only the services it depends on (RabbitMQ):

```bash
docker compose up --build printz-service
```

The `Dockerfile` is a multi-stage build on `node:24-bookworm-slim`, the same as the other services; the final image only contains the compiled `dist/` and production `node_modules`. In Docker Compose, `RABBITMQ_URL` points to the `rabbitmq` service name instead of `localhost`, because inside a container `localhost` is the container itself.

On every start, `entrypoint.sh` runs `prisma migrate deploy` before the server starts. With `SEED_DATABASE=true`, which Docker Compose sets, it then also runs the seed (see [Seed](#seed)). The database lives in the named volume `printz-data`, so it survives restarts; `docker compose down -v` removes it.

---

## Project Structure

```text
src/
├── app.ts                  # Express app with /health, kept separate so tests can import it
├── server.ts               # Loads .env, starts the HTTP server, then connects to RabbitMQ
├── generated/prisma/       # Generated Prisma client (git-ignored, created by npm install)
├── lib/
│   ├── RabbitMQConnection.ts   # Connection that retries with backoff and reconnects when lost
│   ├── rabbitmq.ts             # The shared connection instance, declares the topology on connect
│   └── prisma.ts               # The shared Prisma client for the PRINTZ database
└── messaging/
    └── topology.ts         # All exchange, queue and routing key names, and declareTopology()
prisma/
├── schema.prisma           # Database models, see "Database" below
├── migrations/             # SQL migrations, applied with prisma migrate
└── seed.ts                 # Gives the coming days a default daily capacity
tests/
├── app.test.ts             # Jest + supertest tests for the app
├── noHttpClients.test.ts   # Fails when an HTTP client is added to package.json (PZ-TR004)
├── helpers/
│   └── testDatabase.ts     # Creates a fresh, migrated SQLite file per test file
├── lib/
│   ├── RabbitMQConnection.test.ts  # Retry, reconnect and onConnect tests with a fake broker
│   ├── prisma.test.ts      # Tests that the migrations create the tables from the PRINTZ ERD
│   └── ownDatabase.test.ts # Tests that PRINTZ only uses its own database
├── messaging/
│   └── topology.test.ts    # Declare tests with a mocked channel
└── prisma/
    └── seed.test.ts        # Seed tests on a fresh, migrated SQLite file

data/                       # Local SQLite databases (git-ignored)
entrypoint.sh               # Docker start: runs the migrations, the optional seed, then the server
prisma.config.ts            # Prisma config: schema, migrations and DATABASE_URL
tsconfig.json               # TypeScript config (ESM, NodeNext, src/ → dist/)
jest.config.js              # Jest config for ESM + TypeScript
eslint.config.js            # ESLint config, shared rules plus a PRINTZ-only block that blocks HTTP clients
.env.example                # Template for your local .env
```

This service uses native ESM, so relative imports end in `.js` (TypeScript resolves `./app.js` to `app.ts`).

---

## Communication with other services

PRINTZ only talks to other services through its own API and RabbitMQ. It has no HTTP client and never calls another service directly (US-PZ-16). This keeps PRINTZ independent: it starts and keeps working when the webshop, warehouse, DHL or HK is down.

This is not only an agreement: lint and tests enforce it (PZ-TR004), so CI fails when someone breaks it anyway.

- `npm run lint` fails on importing `axios`, `node-fetch`, `undici`, `got`, `http`, `https`, `node:http` or `node:https`, and on using `fetch`. The rules are in the PRINTZ-only block at the end of `eslint.config.js`.
- `tests/noHttpClients.test.ts` fails when one of those HTTP clients is added to `package.json`, before anyone imports it.
- `tests/lib/ownDatabase.test.ts` fails when PRINTZ connects to any database other than its own (see [Database](#database)).

When you need data from another service, subscribe to its events on RabbitMQ instead.

### RabbitMQ topology

Following the RabbitMQ setup in the API Message Design ([products/api-message-design.md](../../../products/api-message-design.md#rabbitmq-setup)), all services share one `topic` exchange, `gifts4u.events`, with the `event_type` as routing key. Every service declares its own queues and only binds the messages it needs. All names live in [src/messaging/topology.ts](src/messaging/topology.ts).

| Direction | Routing key | Queue |
| --- | --- | --- |
| Receives from the warehouse | `print.requested` | `printz.print-requests` (durable) |
| Receives from DHL | `shipment.delivered` (PRINTZ only uses leg `WAREHOUSE_TO_PRINTZ`: the blanks have arrived) | `printz.shipments` (durable) |
| Publishes | `print.started`, `print.completed`, `print.ready_to_ship`, `print.delayed`, `print.failed`, `transport.requested` | None: each receiving service declares its own queue |

PRINTZ declares the exchange, its queues and the bindings after every (re)connect. Declaring is safe to repeat: it only creates what is missing, so the topology comes back after RabbitMQ restarts without its data.

---

## Startup and RabbitMQ

PRINTZ starts without any other service running (US-PZ-14). The HTTP server starts first, then the service connects to RabbitMQ in the background:

- When RabbitMQ is not reachable yet, PRINTZ does not crash but retries with a growing wait: 1s, 2s, 4s, ... up to 30s between attempts.
- When an open connection is lost, PRINTZ starts reconnecting the same way.
- After connecting, PRINTZ declares its exchange and queues (see [RabbitMQ topology](#rabbitmq-topology)). If that fails, the attempt counts as failed and PRINTZ retries.
- `/health` keeps responding the whole time and shows the connection in `broker`.

RabbitMQ can take around 30 seconds to start, so a few failed attempts in the log right after `docker compose up` are normal.

---

## Database

PRINTZ has its own SQLite database (US-PZ-15), managed with Prisma. No other service connects to it: they get PRINTZ's data through its API and events. The tables follow the PRINTZ ERD ([products/erd.md](../../../products/erd.md)):

| Table | Contents |
| --- | --- |
| `print_job` | Print jobs received from the warehouse, with the order number and the delivery address (`ship_to_*`) that PRINTZ needs to request DHL transport to the customer. `print_job_id` comes from the `print.requested` command, so the same job can't be stored twice. A reprint is a print job with `is_reprint` true and the `action_id` of the Control Tower action, so there is no separate reprint table |
| `print_job_item` | The order lines of a print job: SKU, quantity and personalisation, one row per item in `print.requested`. The key is `print_job_id` + `order_item_id`, because a reprint is a new print job for the same order item |
| `print_exception` | Simulated machine breakdowns and failed prints per print job, with the reason, problem dimension and, for a delay, the revised ready date |
| `daily_capacity` | How many jobs PRINTZ can print on a day. A print job's `scheduled_date` points to one of these days |
| `outbox_event` | Events waiting to be published to RabbitMQ (outbox pattern), so none are lost when the broker is down. `published_at` is empty while an event is pending |

A print job starts as `WAITING_FOR_BLANKS` until DHL has delivered the blanks, then moves through `QUEUED`, `PRINTING`, `PRINTED` and `READY_TO_SHIP` (API specification). An exception is not a status but a `print_exception` row.

After changing `prisma/schema.prisma`, create a new migration with `npm run prisma:migrate -- --name <short-description>`. With Prisma 7 the client is not regenerated by a migration, so run `npm run prisma:generate` afterwards. After pulling a new migration, run `npm run prisma:migrate` and `npm run prisma:generate`.

### Seed

`npm run prisma:seed` gives today and the next 30 days a default capacity of 50 print jobs per day (US-PZ-15 AC3). Both numbers are constants at the top of [prisma/seed.ts](prisma/seed.ts).

The seed only creates days that don't have a capacity yet. A capacity that was already set is never overwritten, so it is safe to run on every start: each run only adds the new days at the end. In Docker it runs on every container start when `SEED_DATABASE` is `true`.

---

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Always returns `200` while the service runs, with `{ "status": "ok", "service": "printz-service", "environment": "development", "broker": "connected" }`. `broker` is `"disconnected"` while PRINTZ is (re)connecting to RabbitMQ |

---

## Environment Variables

Configuration is read from a `.env` file in the service folder, loaded via `import 'dotenv/config'` as the very first import in `src/server.ts`. `.env` is git-ignored, so each developer keeps their own copy. Create it from the committed template:

```bash
cp .env.example .env
```

| Variable | Description | Default if unset |
| --- | --- | --- |
| `DATABASE_URL` | The PRINTZ SQLite database. The only database PRINTZ connects to | `file:./data/database.sqlite` |
| `RABBITMQ_URL` | AMQP URL of the message broker | `amqp://guest:guest@localhost:5672` |
| `PORT` | Port the service listens on | `4004` |
| `NODE_ENV` | Runtime environment | `development` |
| `SEED_DATABASE` | Docker only: `true` runs the seed in `entrypoint.sh` after the migrations | not seeded |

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
npm run prisma:migrate   # Apply migrations, or create one after a schema change
npm run prisma:seed      # Give the coming days a default daily capacity
npm run prisma:generate  # Regenerate the Prisma client
npm run prisma:studio    # Browse the database in the browser
```

---

## License

MIT
