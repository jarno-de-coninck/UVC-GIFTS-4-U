# dhl-service

The service for DHL, the transport company of GIFTS-4-U. It will receive transport requests for every leg (Hong Kong → warehouse, warehouse → PRINTZ, PRINTZ → customer and returns from the customer), register each shipment with a tracking number and a van estimate, and publish every status change as an event. See the DHL section of [products/api-specification.md](../../../products/api-specification.md) for the planned endpoints and events, and the use case [Deliver shipment](../../../products/use-cases/deliver-shipment.md) for the full flow.

> For now the service receives transport requests, saves them as shipments with a van estimate and publishes `shipment.registered` through its outbox. Through its API a shipment can be listed, looked up and advanced to `PICKED_UP`, `IN_TRANSIT` and `DELIVERED`, which publishes the matching event. It has a health endpoint, its own database and a Docker setup. The delay and failure scenarios and the DHL frontend are added in later issues.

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
├── app.ts                  # Express app with /health and the shipment routes, kept separate so tests can import it
├── server.ts               # Loads .env, starts the HTTP server, connects to RabbitMQ and starts the outbox relay
├── generated/prisma/      # Generated Prisma client (git-ignored, created by npm install)
├── consumers/
│   ├── TransportRequestConsumer.ts  # Saves every transport.requested as a REGISTERED shipment plus its shipment.registered
│   └── index.ts                     # The consumer instances, wired to the DHL database
├── lib/
│   ├── live.ts                 # Live updates for the shipments table (Server-Sent Events)
│   ├── prisma.ts               # The Prisma client for the DHL database
│   ├── RabbitMQConnection.ts   # Connection that retries with backoff and reconnects when lost
│   └── rabbitmq.ts             # The shared connection and sender, declare the topology, open the sender and start consuming on connect
├── messaging/
│   ├── ChannelSender.ts    # Publishes on a confirm channel, reopened on every (re)connect
│   ├── consume.ts          # Reads a queue, acks a message only after it is handled
│   ├── EventPublisher.ts   # Checks an event against its schema, then sends it
│   ├── OutboxRelay.ts      # Background job that publishes the outbox and marks what RabbitMQ confirmed
│   ├── schemas.ts          # zod schemas of the messages DHL receives and publishes (API Message Design)
│   └── topology.ts         # All exchange, queue and routing key names, and declareTopology()
├── routes/
│   └── shipments.ts        # GET /shipments, GET /shipments/:trackingNumber and POST .../advance
└── shipments/
    ├── address.ts          # Address type and the one-line format stored in the database
    ├── advanceShipment.ts  # Next status + SHIPMENT_EVENT + status event in the outbox, in one transaction
    ├── deliveryDate.ts     # Expected delivery date: pickup date + transit time per leg
    ├── shipmentResource.ts # The Shipment the API returns, with van estimate and history
    ├── shipmentStatus.ts   # The next status of a shipment, so no step can be skipped
    ├── trackingNumber.ts   # Random, unique tracking numbers like DHL-K7QW2M9XRT
    └── vanEstimate.ts      # Van type and number of vans from the van capacity table
prisma/
├── schema.prisma           # DHL database schema (DHL ERD)
└── migrations/             # SQL migrations, applied with prisma migrate
data/                       # Local SQLite database (git-ignored)
tests/
├── app.test.ts             # Jest + supertest tests for the app
├── consumers/
│   └── TransportRequestConsumer.test.ts  # One shipment per leg, tracking numbers, shipment.registered in the outbox, invalid requests
├── helpers/
│   ├── fakeChannel.ts      # A fake RabbitMQ channel: the test delivers messages and checks the acks
│   └── testDatabase.ts     # Creates a fresh, migrated SQLite file per test file
├── noHttpClients.test.ts   # Fails when an HTTP client is added to package.json or used in src (DHL-TR004)
├── lib/
│   ├── live.test.ts                # Every open table is notified, a closed one is not
│   ├── ownDatabase.test.ts         # DHL only uses its own database
│   ├── prisma.test.ts              # Migrations create the DHL tables and van capacities
│   └── RabbitMQConnection.test.ts  # Retry, reconnect and onConnect tests with a fake broker
├── messaging/
│   ├── ChannelSender.test.ts   # Publish options, wait for the confirm, no channel while RabbitMQ is down
│   ├── consume.test.ts         # Ack after handling, requeue once, drop what is not JSON
│   ├── EventPublisher.test.ts  # Only valid events are sent
│   ├── fixtures.ts             # Valid shipment events to copy in tests
│   ├── OutboxRelay.test.ts     # Publish once, mark as published, wait while RabbitMQ is down, within 2 seconds
│   ├── schemas.test.ts         # Which transport requests and shipment events are valid
│   └── topology.test.ts        # Declare tests with a mocked channel
├── routes/
│   └── shipments.test.ts       # List, filters, paging, one shipment, advance step by step, 404 and 409
└── shipments/
    ├── advanceShipment.test.ts # Status events, two advances at the same time, rollback
    ├── deliveryDate.test.ts    # Transit time per leg, weekends skipped
    ├── shipmentStatus.test.ts  # Next status, delivered and failed refused, continue after a delay
    ├── trackingNumber.test.ts  # Format and uniqueness
    └── vanEstimate.test.ts     # Smallest van that fits, several vans, capacities from the table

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

### Receiving transport requests

DHL consumes `transport.requested` from its queue `dhl.transport-requests` (US-DHL-01). The same consumer handles every leg: the Warehouse sends `WAREHOUSE_TO_PRINTZ`, PRINTZ `PRINTZ_TO_CUSTOMER`, HK Export `SUPPLIER_TO_WAREHOUSE` and the Webshop `CUSTOMER_TO_WAREHOUSE` (returns).

`TransportRequestConsumer` saves every request as a `shipment`:

- status `REGISTERED` ("Requested" in the user stories), plus a first `shipment_event` `REGISTERED`, so the history always starts there. Both are saved in one statement.
- a unique `tracking_number` like `DHL-K7QW2M9XRT` (US-DHL-02 AC1). It is random, with no `0`, `O`, `1` or `I` because they are easy to mix up. In the very rare case that a number is already taken, DHL tries a new one, at most 3 times.
- linked to its order, restock order or return through `reference_type` and `reference_id` (US-DHL-02 AC2), and to the request through `request_id`
- the addresses as one line (`Industrieweg 1, 4331 AA Middelburg`), with the country in its own column, because the customs rule needs it
- a van estimate, see [Van estimate](#van-estimate)
- `expected_delivery_date` = `requested_pickup_date` + the transit time of the leg:

| Leg | Transit time | Why |
| --- | --- | --- |
| `SUPPLIER_TO_WAREHOUSE` | 14 days | Hong Kong to the warehouse takes 2 weeks (HK-FR002) |
| `WAREHOUSE_TO_PRINTZ` | Same day | The warehouse and PRINTZ are both in Middelburg |
| `PRINTZ_TO_CUSTOMER` | 1 working day | The whole order is promised within 5 working days (CT-FR028), so DHL's part is short |
| `CUSTOMER_TO_WAREHOUSE` | 1 working day | The same trip back, for a return |

Working days skip the weekend: a parcel picked up on Friday is expected on Monday. The transit times are in `TRANSIT_TIME` in [src/shipments/deliveryDate.ts](src/shipments/deliveryDate.ts).

The message is acknowledged only after the shipment is saved, so it is not lost when DHL stops halfway: RabbitMQ delivers it again. When saving fails, `consume.ts` requeues the message once after 2 seconds and then drops it, so it can never loop (the same as hk-export-service).

**Invalid requests (US-DHL-01 AC4).** Before anything is saved, the message is checked against the zod schema in [src/messaging/schemas.ts](src/messaging/schemas.ts), the same approach as hk-export-service and warehouse-service. A request is rejected when, for example:

- `parcel.weight_kg` or `parcel.volume_cm3` is missing, 0 or negative (DHL needs both to estimate the vans)
- `leg` or `reference_type` is unknown, or the `reference_type` does not belong to the leg (`SUPPLIER_TO_WAREHOUSE` needs `RESTOCK_ORDER`, `WAREHOUSE_TO_PRINTZ` and `PRINTZ_TO_CUSTOMER` need `ORDER`, `CUSTOMER_TO_WAREHOUSE` needs `RETURN`)
- a return has no `order_id`, an ID is not a uuid, a date is not an ISO timestamp or a country is not a 2-letter code
- the `producer` is not a service that asks DHL for transport (`WAREHOUSE`, `PRINTZ`, `HK_EXPORT`, `WEBSHOP`)

A rejected request saves nothing. The error is logged with its `request_id` and `event_id` and the fields that are wrong, for example:

```text
Rejected transport request (request_id bbbbbbbb-..., event_id 5f0c3a52-...): it does not match the event contract
✖ Invalid input: expected number, received undefined
  → at data.parcel.weight_kg
```

The message is then removed from the queue and not retried, because it would fail the same way every time.

Not yet in this step: ignoring a request that arrives twice (US-DHL-14).

**Try it yourself.** HK Export already sends `transport.requested` when a restock order is dispatched. To try another leg, publish one by hand. Start DHL and RabbitMQ (`docker compose up --build dhl-service` in `code/backend`), then:

```bash
docker compose exec rabbitmq rabbitmqadmin publish exchange=gifts4u.events routing_key=transport.requested \
  payload='{"event_id":"5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11","event_type":"transport.requested","event_version":1,"occurred_at":"2026-12-11T14:00:00Z","producer":"PRINTZ","correlation_id":"aaaaaaaa-1111-4111-8111-111111111111","data":{"request_id":"bbbbbbbb-2222-4222-8222-222222222222","leg":"PRINTZ_TO_CUSTOMER","reference_type":"ORDER","reference_id":"aaaaaaaa-1111-4111-8111-111111111111","origin":{"street":"Printstraat 5","postal_code":"4331 BB","city":"Middelburg","country":"NL"},"destination":{"street":"Hoofdstraat 10","postal_code":"3511 CD","city":"Utrecht","country":"NL"},"parcel":{"weight_kg":2.5,"volume_cm3":12000},"is_priority":false,"requested_pickup_date":"2026-12-11T14:00:00Z"}}'
docker compose logs dhl-service
```

The log shows `Shipment DHL-... registered for PRINTZ_TO_CUSTOMER (ORDER aaaaaaaa-...), 1 × SMALL_VAN, expected 2026-12-14T14:00:00.000Z`: picked up on Friday, so delivered on Monday. Change `"weight_kg":2.5` to `4000` to get 3 × `LARGE_VAN`. Remove `"weight_kg":2.5,` from the payload and publish again to see the request being rejected. You can also publish from the RabbitMQ management UI (<http://localhost:15672>, `guest` / `guest`): **Exchanges > gifts4u.events > Publish message**, routing key `transport.requested`.

### Van estimate

Every shipment gets an estimate of the van type and the number of vans (US-DHL-03, DHL-FR003), sent as `van_type` and `van_count` in `shipment.registered`. The capacities come from the `van_capacity` table (see [Database](#database)), never from the code, so changing a row changes the next estimate (AC3).

The rule in [src/shipments/vanEstimate.ts](src/shipments/vanEstimate.ts): **as few vans as possible, and of those the smallest van type**. Weight and volume are both checked, and the one that fills the van first decides.

| Parcel | Estimate | Why |
| --- | --- | --- |
| 2.5 kg, 12,000 cm³ | 1 × `SMALL_VAN` | Fits in a small van (AC1) |
| 1,000 kg, 12,000 cm³ | 1 × `MEDIUM_VAN` | Too heavy for a small van (750 kg) (AC2) |
| 100 kg, 10,000,000 cm³ | 1 × `LARGE_VAN` | Too big for a small or medium van (AC2) |
| 4,000 kg, 12,000 cm³ | 3 × `LARGE_VAN` | Too heavy for one van: 3 large vans is the fewest (AC2) |

Like the API specification, the estimate is calculated and not stored in its own column.

### Publishing events (outbox)

DHL never publishes straight to RabbitMQ. It uses the same outbox as hk-export-service and warehouse-service, so an event is not lost while RabbitMQ is down (DHL-FR012):

1. `TransportRequestConsumer` saves the shipment, its first `shipment_event` and a `shipment.registered` row in `outbox_event` in **one transaction** (US-DHL-13 AC1). There is never a shipment without its event, or the other way around. In the same way, `/advance` saves the new status, its `shipment_event` and the status event in one transaction.
2. `OutboxRelay` runs every `OUTBOX_RELAY_INTERVAL_MS` (500 ms by default). It reads up to `OUTBOX_RELAY_BATCH_SIZE` rows without `published_at` (100 by default), oldest first, and sends each through `EventPublisher`, which checks it against the schema in [src/messaging/schemas.ts](src/messaging/schemas.ts).
3. `ChannelSender` publishes it on `gifts4u.events` with the `event_type` as routing key, on a confirm channel. Only after RabbitMQ confirms it does the relay set `published_at`, so it is never published again (US-DHL-13 AC3).

While RabbitMQ is down, the round stops, the events stay in the outbox and a later round publishes them once DHL has reconnected. The relay logs this only once, not every round. An event that breaks the contract is never published: it is logged and stays in the outbox, because that can only be a bug in DHL.

Every shipment event contains the ShipmentBase fields (`shipment_id`, `tracking_number`, `request_id`, `leg`, `reference_type`, `reference_id`, `is_redelivery`), so every service can link the tracking number to its order or restock order (US-DHL-02 AC3). On top of that:

| Event | Extra fields | Sent when |
| --- | --- | --- |
| `shipment.registered` | `expected_delivery_date`, `van_type`, `van_count` | A transport request is saved |
| `shipment.picked_up` | `picked_up_at` | `/advance` on a `REGISTERED` shipment (US-DHL-04 AC1) |
| `shipment.in_transit` | none (`location` is optional and not sent yet) | `/advance` on a `PICKED_UP` shipment (AC2) |
| `shipment.delivered` | `delivered_at` | `/advance` on an `IN_TRANSIT` shipment (AC3) |

`correlation_id` is copied from the transport request and saved on the shipment, so all events of a shipment have the same one: the order or restock order (for a return, the order it belongs to). `shipment.registered` has the request's `event_id` as `causation_id`; the status events have none, because they come from the DHL frontend and not from a message.

An event is published within about 1 second after the shipment is saved, well within the 2 seconds of DHL-NFR001. Keep `OUTBOX_RELAY_INTERVAL_MS` at 500 or less: a round is skipped while the previous one is still busy, so an event can wait almost two intervals.

---

## Startup and RabbitMQ

DHL starts without any other service running (US-DHL-15). The HTTP server starts first, then the service connects to RabbitMQ in the background:

- When RabbitMQ is not reachable yet, DHL does not crash but retries with a growing wait: 1s, 2s, 4s, ... up to 30s between attempts.
- After connecting, DHL declares its exchange and queues (see [RabbitMQ topology](#rabbitmq-topology)), opens the channel it publishes on and starts consuming transport requests. If that fails, the attempt counts as failed and DHL retries.
- The outbox relay starts right away, also while RabbitMQ is not connected: until then, events wait in the outbox.
- When an open connection is lost, DHL starts reconnecting the same way.
- `/health` keeps responding the whole time and shows the connection in `broker`.

RabbitMQ can take around 30 seconds to start, so a few failed attempts in the log right after `docker compose up` are normal.

---

## Database

DHL has its own SQLite database (US-DHL-16), managed with Prisma. No other service connects to it: they get DHL's data through its API and events. The only connection is in [src/lib/prisma.ts](src/lib/prisma.ts), and `tests/lib/ownDatabase.test.ts` fails when another file opens a database or the `dhl-data` volume is shared. The tables follow the DHL ERD ([products/erd.md](../../../products/erd.md#dhl)):

| Table | Contents |
| --- | --- |
| `shipment` | One row per shipment, with a unique `tracking_number`, the `leg`, the `reference_type` and `reference_id` (order, restock order or return), the `correlation_id` of its transport request, the addresses, weight, volume, `status` and `expected_delivery_date`. A re-delivery is a new row with `is_redelivery` true |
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
| `GET` | `/shipments` | All shipments, newest first, as `{ data, page, page_size, total }`. Optional filters `leg` and `status`, and `page` (default 1) and `page_size` (default 25), like hk-export-service. An unknown leg or status or an invalid page gives `400 VALIDATION_FAILED` |
| `GET` | `/shipments/stream` | Server-Sent Events: one message every time a shipment was saved or changed, so the DHL frontend reloads its table (US-DHL-05 AC2) |
| `GET` | `/shipments/{tracking_number}` | One Shipment, or `404 NOT_FOUND` |
| `POST` | `/shipments/{tracking_number}/advance` | Moves the shipment to its next status, publishes the event and returns `200` with the Shipment. `404` for an unknown tracking number, `409 CONFLICT` for a delivered or failed shipment |

Through the gateway the same paths start with `/api/dhl`, for example `GET http://localhost:3000/api/dhl/shipments`.

**The Shipment resource** has the `shipment` columns in `snake_case` (dates in ISO 8601, UTC), plus `van_type` and `van_count` (calculated with the current van capacity table, see [Van estimate](#van-estimate)) and `history`: the `shipment_event` rows, oldest first.

**Advancing a shipment (US-DHL-04).** A shipment always moves one step: `REGISTERED` → `PICKED_UP` → `IN_TRANSIT` → `DELIVERED`. The next status is calculated from the current one in [src/shipments/shipmentStatus.ts](src/shipments/shipmentStatus.ts); the caller cannot choose it, so a step can never be skipped (AC4). Each step saves a `shipment_event` with the time (AC5) and writes its event to the outbox (see [Publishing events](#publishing-events-outbox)).

- A `DELIVERED` shipment gives `409` with `Shipment DHL-... is already delivered`. Nothing is saved or published.
- A `FAILED` shipment also gives `409`: the Control Tower can ask for a re-delivery, which becomes a new shipment.
- A `DELAYED` shipment continues from the last step it reached, so a delay never skips or repeats a step.
- Two advances at the same moment cannot both go through: the status is only changed while it is still the one that was read. The second one gets `409` and is asked to reload.

**Try it yourself.** Register a shipment as in [Receiving transport requests](#receiving-transport-requests), then:

```bash
curl http://localhost:4005/shipments?status=REGISTERED
curl -X POST http://localhost:4005/shipments/DHL-.../advance   # PICKED_UP, then IN_TRANSIT, then DELIVERED
curl -X POST http://localhost:4005/shipments/DHL-.../advance   # once more after DELIVERED: 409
```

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
| `DATABASE_URL` | SQLite file of the DHL database | `file:./data/database.sqlite` |
| `RABBITMQ_URL` | AMQP URL of the message broker | `amqp://guest:guest@localhost:5672` |
| `OUTBOX_RELAY_INTERVAL_MS` | Time between outbox relay rounds, in milliseconds. Keep it at 500 or less (DHL-NFR001) | `500` |
| `OUTBOX_RELAY_BATCH_SIZE` | The most outbox events one round publishes | `100` |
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
