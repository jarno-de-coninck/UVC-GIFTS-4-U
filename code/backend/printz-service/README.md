# printz-service

The service for PRINTZ Middelburg, the print company that personalises the products. It will receive print orders from the warehouse, print B2B orders first, report every print step and request DHL transport to the customer when a product is ready. See the PRINTZ section of [products/api-specification.md](../../../products/api-specification.md) for the planned endpoints and events.

> For now the service has a health endpoint, a RabbitMQ connection and its own database, declares its exchange and queues, runs in Docker and saves the print orders it receives from the warehouse. The other print job features are added in later issues.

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
├── app.ts                  # Express app with /health, the print job, scenario and capacity routes, kept separate so tests can import it
├── server.ts               # Loads .env, starts the HTTP server, connects to RabbitMQ and starts the outbox relay
├── generated/prisma/       # Generated Prisma client (git-ignored, created by npm install)
├── consumers/
│   ├── PrintRequestConsumer.ts # Validates print.requested messages and saves them as print jobs with their order lines, planned on a free day, queued when their blanks are already there
│   ├── ShipmentConsumer.ts     # Saves every delivery of blanks (shipment.delivered) and queues the print job it is for
│   └── index.ts                # The consumer instances, wired to the PRINTZ database
├── routes/
│   ├── printJobs.ts        # The /print-jobs endpoints; they only write to the database
│   ├── scenarios.ts        # The scenario endpoints; they only write to the database
│   └── capacity.ts         # The /capacity endpoints: the capacity per day
├── capacity/
│   └── dailyCapacity.ts    # Showing and setting the capacity per day, and the first day with room for a new print job
├── printJobs/
│   ├── advancePrintJob.ts  # Moves a print job to its next status and writes the event to the outbox in one transaction
│   ├── printAgain.ts       # Puts a FAILED print job back in the queue
│   ├── printJobStatus.ts   # The order of the statuses: nextStatus()
│   ├── printJobResource.ts # Turns a print job row into the PrintJob of the API specification
│   ├── printQueue.ts       # The print queue order (B2B first, then by arrival) and finding one print job
│   ├── skuDimensions.ts    # Weight and volume per SKU, for the parcel of a job that is ready to ship
│   └── transportRequest.ts # The transport.requested to DHL, which jobs are shipped together, and PRINTZ's address
├── scenarios/
│   ├── machineBreakdown.ts # Delays every job on the machine and writes a print.delayed per job to the outbox
│   ├── machineRepair.ts   # Whether the printer is broken down, and confirming its repair
│   └── printFailed.ts      # Makes a printing job FAILED and writes a print.failed to the outbox
├── lib/
│   ├── RabbitMQConnection.ts   # Connection that retries with backoff and reconnects when lost
│   ├── rabbitmq.ts             # The shared connection and sender; on connect declares the topology, opens the sender and starts consuming
│   ├── prisma.ts               # The shared Prisma client for the PRINTZ database
│   └── pagination.ts           # Reads page and page_size of a list request; the Page format of every list
└── messaging/
    ├── topology.ts         # All exchange, queue and routing key names, and declareTopology()
    ├── consume.ts          # Reads a queue, acks each message only after it is handled and requeues a failed one once after 2 seconds
    ├── incomingSchemas.ts  # zod schemas of the messages PRINTZ receives (the shared event contract)
    ├── schemas.ts          # zod schemas of the events PRINTZ publishes (the shared event contract)
    ├── EventPublisher.ts   # Validates every event against the schemas before sending it
    ├── ChannelSender.ts    # Sends events over a RabbitMQ confirm channel and waits for the broker's confirm
    └── OutboxRelay.ts      # Background job that publishes the pending outbox events, oldest first
prisma/
├── schema.prisma           # Database models, see "Database" below
├── migrations/             # SQL migrations, applied with prisma migrate
└── seed.ts                 # Gives the coming days a default daily capacity
tests/
├── app.test.ts             # Jest + supertest tests for the app
├── noHttpClients.test.ts   # Fails when an HTTP client is added to package.json (PZ-TR004)
├── consumers/
│   ├── PrintRequestConsumer.test.ts # Saving and rejecting print orders, duplicates, blanks that arrived first and acks, on a real test database
│   └── ShipmentConsumer.test.ts     # Queueing a print job when its blanks arrive, before or after its print order, other legs, duplicates and acks
├── helpers/
│   ├── testDatabase.ts     # Creates a fresh, migrated SQLite file per test file, and can make outbox writes fail
│   └── fakeChannel.ts      # A fake RabbitMQ channel, so tests can deliver messages without RabbitMQ
├── routes/
│   ├── printJobs.test.ts   # Supertest tests for the /print-jobs endpoints on a real test database
│   ├── scenarios.test.ts   # Supertest tests for the scenario endpoints on a real test database
│   └── capacity.test.ts    # Supertest tests for the /capacity endpoints on a real test database
├── capacity/
│   └── dailyCapacity.test.ts # Planning on the first free day, full and closed days, and showing and setting the capacity
├── printJobs/
│   ├── advancePrintJob.test.ts # Status changes, their events in the outbox, two requests at once, and the rollback when the outbox write fails
│   ├── printAgain.test.ts  # A failed job back in the queue, every other status refused, two requests at once
│   ├── printJobStatus.test.ts  # The order of the statuses
│   ├── printQueue.test.ts  # The queue order: B2B before B2C, each by arrival, the next job to print, and pages
│   ├── skuDimensions.test.ts   # The parcel of a print job
│   └── transportRequest.test.ts # The transport request: contract, addresses and priority
├── scenarios/
│   ├── machineBreakdown.test.ts # Which jobs are delayed, the print.delayed events and the rollback
│   ├── machineRepair.test.ts # The state of the printer and confirming the repair
│   └── printFailed.test.ts # Which jobs can fail, the print.failed event, two requests at once and the rollback
├── lib/
│   ├── RabbitMQConnection.test.ts  # Retry, reconnect and onConnect tests with a fake broker
│   ├── prisma.test.ts      # Tests that the migrations create the tables from the PRINTZ ERD
│   └── ownDatabase.test.ts # Tests that PRINTZ only uses its own database
├── messaging/
│   ├── topology.test.ts    # Declare tests with a mocked channel
│   ├── consume.test.ts     # Ack, requeue and drop tests with a fake channel
│   ├── incomingSchemas.test.ts # Which print orders the print.requested schema accepts and rejects
│   ├── schemas.test.ts     # Which PRINTZ events match the event contract
│   ├── EventPublisher.test.ts  # Valid events are sent, invalid ones are logged and not sent
│   ├── ChannelSender.test.ts   # Publishing and broker confirms with a fake confirm channel
│   ├── OutboxRelay.test.ts     # Pending, published and in-order outbox events with a fake sender
│   └── fixtures.ts         # Valid examples of every message PRINTZ receives and publishes, for the tests to change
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

### Event contract

Every event PRINTZ publishes is checked against the shared event contract from the API Message Design before it is sent (US-PZ-16 AC2). The contract is written as [zod](https://zod.dev) schemas in [src/messaging/schemas.ts](src/messaging/schemas.ts): the envelope (`event_id`, `event_type`, `event_version`, `occurred_at`, `producer`, `correlation_id`, `causation_id`, `data`) and the `data` of each PRINTZ event: `print.started`, `print.completed`, `print.ready_to_ship`, `print.delayed`, `print.failed` and `transport.requested`.

Where the design fixes a value for PRINTZ, the schemas check it too: `producer` is `PRINTZ`, every print event has the `PrintJobBase` fields (`print_job_id`, `order_id`, `is_reprint`), a machine breakdown is a `TIME` problem with a `revised_date`, a failed print is a `QUALITY` problem, transport is always `PRINTZ_TO_CUSTOMER` for an `ORDER`, and `correlation_id` is the order the event is about.

`EventPublisher.publish()` sends a valid event to `gifts4u.events` with its `event_type` as routing key. `ChannelSender` does the sending over a confirm channel, so it only resolves once RabbitMQ has the message. An invalid event is not published; PRINTZ logs it with every field that is wrong:

```text
Not publishing print.failed: it does not match the event contract
✖ Invalid input: expected "QUALITY"
  → at data.exception.problem_dimension
```

When the API Message Design changes, update the schemas and the examples in `tests/messaging/fixtures.ts` together.

### Outbox

PRINTZ does not send its events to RabbitMQ directly. It saves each event in the `outbox_event` table, and a background job, the `OutboxRelay` in [src/messaging/OutboxRelay.ts](src/messaging/OutboxRelay.ts), sends them (outbox pattern, API Message Design). That way no print status gets lost when RabbitMQ is down (US-PZ-13):

- About every 500 ms the relay reads the events without `published_at`, oldest first, and publishes them with the `EventPublisher`.
- An event only gets a `published_at` after RabbitMQ has confirmed it. Until then it is "Pending".
- When RabbitMQ is down, the round stops at the first event and the rest stay pending. PRINTZ keeps working, because the API only writes to the database. Once RabbitMQ is back, the next round sends the pending events in the order they were created (AC2 + AC3).
- PRINTZ logs only the first failed round, not one line every half second:

  ```text
  Could not publish outbox events (No open RabbitMQ channel), retrying every round
  ```

- An event that breaks the [event contract](#event-contract) is logged, not published and stays in the outbox. That can only be a bug in PRINTZ; the valid events after it are still sent.

`OUTBOX_RELAY_INTERVAL_MS` and `OUTBOX_RELAY_BATCH_SIZE` in `.env` change the time between rounds and the most events per round. Every status change writes its event in the same transaction as the change itself (AC1), see [Endpoints](#endpoints).

### Receiving print orders

PRINTZ consumes `print.requested` from its queue `printz.print-requests` (US-PZ-01). A reprint arrives the same way: the Control Tower sends `reprint.requested` to the warehouse, which reserves a new blank and sends a `print.requested` with `is_reprint` true and the `action_id` of the Control Tower action.

`PrintRequestConsumer` first checks every message against `PrintRequestedEvent` in [src/messaging/incomingSchemas.ts](src/messaging/incomingSchemas.ts), the contract from the API Message Design. For a valid message it saves, in one transaction:

- a `print_job` with status `WAITING_FOR_BLANKS`, `is_priority` (B2B first), `is_reprint`, `action_id`, the delivery address `ship_to` (for the transport to the customer later), `required_ready_date` as `expected_ready_date` and the first day with free capacity as `scheduled_date`, see [Daily capacity](#daily-capacity)
- a `print_job_item` for every order line, with its SKU, quantity and personalisation

The job is not `QUEUED` yet: PRINTZ can only print it once DHL has delivered the blanks (`shipment.delivered`, leg `WAREHOUSE_TO_PRINTZ`), as the API Message Design describes, see [Receiving the blanks](#receiving-the-blanks).

#### Rejected print orders

PRINTZ rejects a print order as a whole when one of these is true (US-PZ-01 AC2):

| Rule | Why |
| --- | --- |
| An item has no `personalisation` | PRINTZ can not print an item without an image or a text. The API Message Design allows it (a blank product), but such an item never needs PRINTZ. |
| `type` `TEXT` without a `text`, or `PHOTO` / `LOGO` without an `asset_url` | There is nothing to print (API Message Design > Personalisation) |
| `items` is empty, or an item has a `quantity` below 1 | There is nothing to print |
| An item has a `sku` that is not in the fixed list (API Message Design > SKUs) | PRINTZ knows no weight and volume for it, so the job would get stuck after printing, when its parcel is made |
| `is_reprint` is true without an `action_id` | A reprint always comes from a Control Tower action |
| The envelope is wrong: a missing field, another `event_type`, a `producer` other than `WAREHOUSE`, or a `correlation_id` that is not the `order_id` | The message does not follow the shared event contract |

A rejected print order is not saved, not even one of its items. PRINTZ logs its `event_id`, its `print_job_id` and every field that is wrong, and acknowledges the message, because it would fail the same way every time:

```text
Rejected print order (event_id 5f0c3a52-..., print_job_id 3c9a1f2e-...): it does not match the event contract
✖ asset_url is required when personalisation type is PHOTO or LOGO
  → at data.items[0].personalisation.asset_url
```

The message is acknowledged only after it is saved, so it is not lost when PRINTZ stops halfway; RabbitMQ then delivers it again. A print order that arrives twice is ignored and logged as a duplicate: `print_job_id` is the primary key (US-PZ-01 AC3).

| What happens | What PRINTZ does with the message |
| --- | --- |
| Saved | Acknowledged |
| Already saved (duplicate) | Logged and acknowledged, nothing is saved again |
| Invalid (breaks the contract) | Logged and acknowledged: it would fail the same way every time |
| Not JSON | Logged and dropped without requeueing, for the same reason |
| Saving fails, e.g. the database is briefly unavailable | Requeued once after 2 seconds; dropped when it fails again on that redelivery, so it can never loop |
| PRINTZ crashes before the ack | Delivered again after the restart: saved then, or ignored as a duplicate |
| A reprint of an order PRINTZ does not know | Not saved, `print.failed` written to the outbox, logged and acknowledged (see below) |

#### Refused reprints

A reprint is only asked after the order was delivered, so PRINTZ printed its original job. When PRINTZ has no print job of the order at all, the reprint is refused (US-PZ-05 AC3): it is not saved, and a `print.failed` (`PRINT_FAILED`, `QUALITY`) goes to the outbox in the same transaction, so the Control Tower shows on the order why the reprint is not printed. The message is acknowledged and logged:

```text
Refused reprint 7a8b9c0d-...: PRINTZ has no print job of order G4U-2026-000123, print.failed written to the outbox
```

**Try it yourself.** The warehouse does not publish `print.requested` yet (#141), so publish one by hand. Start PRINTZ and RabbitMQ (`docker compose up --build printz-service` in `code/backend`), then:

```bash
docker compose exec rabbitmq rabbitmqadmin publish exchange=gifts4u.events routing_key=print.requested \
  payload='{"event_id":"5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11","event_type":"print.requested","event_version":1,"occurred_at":"2026-12-11T10:00:00Z","producer":"WAREHOUSE","correlation_id":"8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e","data":{"print_job_id":"3c9a1f2e-7b4d-4e8a-9f1c-2d3e4f5a6b7c","order_id":"8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e","order_number":"G4U-2026-000123","is_priority":true,"is_reprint":false,"items":[{"order_item_id":"a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d","sku":"MUG-WHT-330ML-001","quantity":2,"personalisation":{"type":"TEXT","text":"Happy birthday!"}}],"ship_to":{"street":"Edisonweg 4","postal_code":"4382 NW","city":"Vlissingen","country":"NL"},"required_ready_date":"2026-12-16T00:00:00Z"}}'
docker compose logs printz-service
```

The log shows `Print job 3c9a1f2e-... saved as WAITING_FOR_BLANKS (order G4U-2026-000123, 1 item(s))`. Publish it again to see the duplicate being ignored. Remove the `"text"` from the personalisation (and change the `print_job_id`, or it is ignored as a duplicate) to see a print order being rejected. You can also publish from the RabbitMQ management UI (<http://localhost:15672>, `guest` / `guest`): **Exchanges > gifts4u.events > Publish message**, routing key `print.requested`.

### Receiving the blanks

A new print job waits for its blanks (`WAITING_FOR_BLANKS`). The warehouse sends them with DHL, and PRINTZ may only print the job once DHL sends `shipment.delivered` with leg `WAREHOUSE_TO_PRINTZ` (API Message Design, Happy flow step 3). `ShipmentConsumer` consumes these from `printz.shipments` and checks them against `ShipmentDeliveredEvent` in [src/messaging/incomingSchemas.ts](src/messaging/incomingSchemas.ts). The warehouse sends one blanks shipment per print job, and a reprint gets its own, so one delivery queues one job: the oldest job of the order (`reference_id`) that waits for its blanks becomes `QUEUED`, so it can be [advanced](#endpoints). Every delivery is saved in `blanks_delivery`, linked to the job it queued, in the same transaction. No event is published: the event contract has none for `QUEUED`.

The delivery can arrive before its `print.requested`, for example after a restart, when both queues are handled at the same time, or for the blanks of a reprint. Then the delivery is saved without a job, and `PrintRequestConsumer` saves the print job as `QUEUED` straight away when it arrives. So the order in which the two messages arrive does not matter.

| What arrives | What PRINTZ does |
| --- | --- |
| The blanks of an order with a waiting print job | The oldest waiting job becomes `QUEUED`; jobs of the order that are further along keep their status |
| The blanks before their print order | The delivery is saved without a job; the print order queues its job as soon as it arrives |
| The same delivery again (same `tracking_number`) | Nothing |
| A delivery on another leg, e.g. a parcel to a customer | Nothing: it is not about PRINTZ's blanks |
| Invalid (breaks the contract) | Logged and acknowledged |

**Try it yourself.** After publishing the `print.requested` above, publish the delivery of its blanks:

```bash
docker compose exec rabbitmq rabbitmqadmin publish exchange=gifts4u.events routing_key=shipment.delivered \
  payload='{"event_id":"6e5d4c3b-2a19-4f8e-9d7c-6b5a4f3e2d1c","event_type":"shipment.delivered","event_version":1,"occurred_at":"2026-12-12T14:00:00Z","producer":"DHL","correlation_id":"8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e","data":{"shipment_id":"2f3e4d5c-6b7a-4891-8a0b-1c2d3e4f5a6b","tracking_number":"JVGL0612345678901234","request_id":"9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d","leg":"WAREHOUSE_TO_PRINTZ","reference_type":"ORDER","reference_id":"8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e","is_redelivery":false,"delivered_at":"2026-12-12T14:00:00Z"}}'
docker compose logs printz-service
```

The log shows `Blanks JVGL0612345678901234 of order 8e7d6c5b-... delivered: print job ... queued`.

---

## Startup and RabbitMQ

PRINTZ starts without any other service running (US-PZ-14). The HTTP server starts first, then the service connects to RabbitMQ in the background:

- When RabbitMQ is not reachable yet, PRINTZ does not crash but retries with a growing wait: 1s, 2s, 4s, ... up to 30s between attempts.
- When an open connection is lost, PRINTZ starts reconnecting the same way.
- After connecting, PRINTZ declares its exchange and queues (see [RabbitMQ topology](#rabbitmq-topology)), opens the channel it publishes on and starts consuming `printz.print-requests` and `printz.shipments`. If that fails, the attempt counts as failed and PRINTZ retries.
- The [outbox relay](#outbox) starts right away. While RabbitMQ is down its rounds leave the events pending.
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
| `blanks_delivery` | Every delivery of blanks at PRINTZ (`shipment.delivered`, leg `WAREHOUSE_TO_PRINTZ`), by `tracking_number`, with the print job it queued. `print_job_id` is empty while the delivery waits for its print order |
| `machine_breakdown` | Every simulated breakdown of the printer, with the reason, the expected repair time (`delay_hours`) and when it broke down. `repaired_at` is empty until the repair is confirmed; while one is empty the printer is broken down |
| `daily_capacity` | How many jobs PRINTZ can print on a day. A print job's `scheduled_date` points to one of these days |
| `outbox_event` | Events waiting to be published to RabbitMQ (outbox pattern), so none are lost when the broker is down. `published_at` is empty while an event is pending |

A print job starts as `WAITING_FOR_BLANKS` until DHL has delivered the blanks, then moves through `QUEUED`, `PRINTING`, `PRINTED` and `READY_TO_SHIP` (API specification). A failed print makes a `PRINTING` job `FAILED` until it is printed again. An exception is not a status but a `print_exception` row.

After changing `prisma/schema.prisma`, create a new migration with `npm run prisma:migrate -- --name <short-description>`. With Prisma 7 the client is not regenerated by a migration, so run `npm run prisma:generate` afterwards. After pulling a new migration, run `npm run prisma:migrate` and `npm run prisma:generate`.

### Seed

`npm run prisma:seed` gives today and the next 30 days a default capacity of 50 print jobs per day (US-PZ-15 AC3). Both numbers are constants at the top of [prisma/seed.ts](prisma/seed.ts).

The seed only creates days that don't have a capacity yet. A capacity that was already set is never overwritten, so it is safe to run on every start: each run only adds the new days at the end. In Docker it runs on every container start when `SEED_DATABASE` is `true`.

---

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Always returns `200` while the service runs, with `{ "status": "ok", "service": "printz-service", "environment": "development", "broker": "connected" }`. `broker` is `"disconnected"` while PRINTZ is (re)connecting to RabbitMQ |
| `GET` | `/print-jobs` | One page of the print queue: the print jobs as `PrintJob`s, B2B (`is_priority`) first, then in order of arrival. The first `QUEUED` job is the next one to print (US-PZ-04). `?page=1&page_size=25` (the defaults) returns `{ "data": [...], "page": 1, "page_size": 25, "total": 140 }`, `400` `VALIDATION_FAILED` when `page` or `page_size` is not a positive whole number |
| `GET` | `/print-jobs/:printJobId` | One print job as a `PrintJob`. `404` `NOT_FOUND` for an unknown id |
| `POST` | `/print-jobs/:printJobId/advance` | Moves the job one step to its next status, writes the event of that step to the outbox in the same transaction and returns the job, see [Status flow](#status-flow). `404` `NOT_FOUND` for an unknown id, `409` `CONFLICT` when the job cannot be advanced, or cannot start or finish printing because the printer is broken down |
| `POST` | `/print-jobs/:printJobId/print-again` | Puts a `FAILED` job back in the queue, see [Failed print](#failed-print). `200` with the job as a `PrintJob` in status `QUEUED`, `404` `NOT_FOUND` for an unknown id, `409` `CONFLICT` for a job that did not fail |
| `POST` | `/scenarios/machine-breakdown` | Simulates a machine breakdown, see [Machine breakdown](#machine-breakdown). Body `{ "reason": string, "delay_hours": int >= 1 }`. `202` with `{ "affected_order_ids": [...] }`, `400` `VALIDATION_FAILED` for an invalid body |
| `GET` | `/machine` | Whether the printer works, see [Machine breakdown](#machine-breakdown). `200` with `{ "status": "WORKING" }` or `{ "status": "BROKEN_DOWN", "reason": string, "broke_down_at": date, "expected_repair_at": date }` |
| `POST` | `/machine/repair` | Confirms the repair of the printer, see [Machine breakdown](#machine-breakdown). `200` with `{ "status": "WORKING" }`, `409` `CONFLICT` when the printer is not broken down |
| `POST` | `/print-jobs/{print_job_id}/scenarios/print-failed` | Simulates a failed print, see [Failed print](#failed-print). Body `{ "reason": string }`. `202` with `{ "affected_order_ids": [order_id] }`, `404` `NOT_FOUND` for an unknown job, `409` `CONFLICT` when the job is not printing, `400` `VALIDATION_FAILED` for an invalid body |
| `GET` | `/capacity` | The capacity of today and the coming days, earliest first, see [Daily capacity](#daily-capacity). `200` with `[{ "capacity_date": "YYYY-MM-DD", "max_jobs_per_day": int, "planned_jobs": int, "updated_at": date }]` |
| `PUT` | `/capacity/{capacity_date}` | Sets the capacity of one day, see [Daily capacity](#daily-capacity). Body `{ "max_jobs_per_day": int >= 0 }`. `200` with the day, `400` `VALIDATION_FAILED` for a date that is not `YYYY-MM-DD` or an invalid body |

The endpoints follow the PRINTZ section of [products/api-specification.md](../../../products/api-specification.md#printz). A print job is returned as a `PrintJob`: the `print_job` columns in `snake_case`, the `ship_to_*` columns as one `ship_to` address and `items` with each order line's `personalisation_*` columns as one `personalisation` object, the same shapes as in `print.requested`. Dates are ISO 8601 in UTC; `completed_at` is `null` until the job is ready to ship, and `scheduled_date` is the day the job is planned on (midnight UTC), `null` only when no day had room:

```json
{
  "print_job_id": "3c9a1f2e-7b4d-4e8a-9f1c-2d3e4f5a6b7c",
  "order_id": "8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e",
  "order_number": "G4U-2026-000123",
  "is_priority": false,
  "is_reprint": false,
  "action_id": null,
  "status": "PRINTING",
  "ship_to": { "street": "Edisonweg 4", "postal_code": "4382 NW", "city": "Vlissingen", "country": "NL" },
  "scheduled_date": "2026-12-15T00:00:00.000Z",
  "expected_ready_date": "2026-12-16T00:00:00.000Z",
  "created_at": "2026-12-16T09:00:00.000Z",
  "completed_at": null,
  "items": [
    {
      "order_item_id": "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e",
      "sku": "TSH-BLK-M-001",
      "quantity": 1,
      "personalisation": { "type": "TEXT", "text": "Happy birthday!" }
    }
  ]
}
```

The API only writes to the PRINTZ database, so it keeps working while RabbitMQ is down; the outbox relay publishes the event once RabbitMQ is back.

### Status flow

Every `advance` moves a print job exactly one step (US-PZ-02). The order is in `src/printJobs/printJobStatus.ts` (`nextStatus()`), the only place that knows it, so a step can never be skipped:

```text
WAITING_FOR_BLANKS ──(blanks arrive)──▶ QUEUED ──advance──▶ PRINTING ──advance──▶ PRINTED ──advance──▶ READY_TO_SHIP
                                           ▲                    │
                                      print-again         print-failed
                                           │                    ▼
                                           └─────────────────FAILED
```

A `FAILED` job is not advanced: it goes back to `QUEUED` with print-again, see [Failed print](#failed-print).

| Step | Event in the outbox | Also |
| --- | --- | --- |
| `QUEUED` → `PRINTING` | `print.started` with `expected_ready_date` | |
| `PRINTING` → `PRINTED` | `print.completed` with `quantity_printed`: the quantities of all items together | sets `completed_at` |
| `PRINTED` → `READY_TO_SHIP` | `print.ready_to_ship` with `ready_at` and `parcel`: the weight and volume of all items together, from `src/printJobs/skuDimensions.ts` | For the last job of the order: `transport.requested` to DHL, see [Transport to the customer](#transport-to-the-customer) |

The errors of `advance`, all `{ "error": { "code", "message" } }`. Nothing is saved and no event is written:

| Status | Code | When | Message |
| --- | --- | --- | --- |
| `404` | `NOT_FOUND` | Unknown print job | `Print job <id> does not exist` |
| `409` | `CONFLICT` | The job is `WAITING_FOR_BLANKS` | `Print job <id> is still waiting for its blanks, so it cannot be printed yet` |
| `409` | `CONFLICT` | The job is `READY_TO_SHIP` | `Print job <id> is already ready to ship, so it has no next status` |
| `409` | `CONFLICT` | The job is `FAILED` | `Print job <id> failed, so it has to be put back in the queue with print-again first` |
| `409` | `CONFLICT` | Another request moved the job at the same moment, e.g. a double click | `Print job <id> was just moved to <status> by another request` |

The last one is why the update only saves when the job still has the status it was read with: two requests at the same moment move the job one step and write one event, not two.

### Transport to the customer

When the last print job of an order becomes `READY_TO_SHIP`, PRINTZ asks DHL to bring the order to the customer (US-PZ-03). The `transport.requested` is written to the outbox in the same transaction as that job's `print.ready_to_ship`, as the API Message Design sends them together (Happy flow step 4).

Which jobs are shipped together (AC2, `parcelToShip()` in `src/printJobs/transportRequest.ts`):

- The jobs of an order go in one parcel, once all of them are `READY_TO_SHIP`. Until then each job still sends its own `print.ready_to_ship`, but no transport is requested. A job that `FAILED` holds the order back until it is printed again.
- A reprint is shipped on its own, with only its own parcel: it is made after the order was shipped, so it neither waits for nor counts the original jobs.
- The check runs inside the transaction that saves the new status, so two jobs of one order that become ready at the same moment give exactly one transport request.

Its `data`:

| Field | Value |
| --- | --- |
| `request_id` | A new uuid, so DHL never makes two shipments for one request |
| `leg` / `reference_type` / `reference_id` | `PRINTZ_TO_CUSTOMER` / `ORDER` / the `order_id` of the job |
| `origin` | PRINTZ: Drukkerijweg 8, 4332 AA Middelburg, NL (the same address the warehouse sends the blanks to) |
| `destination` | The job's `ship_to`, the customer's address from `print.requested` |
| `parcel` | The weight and volume of all jobs that are shipped together |
| `is_priority` | The job's `is_priority`: `true` for a B2B priority order (AC3) |
| `requested_pickup_date` | The moment the job was packed: DHL may pick it up right away |

### Daily capacity

PRINTZ can only print a limited number of jobs per day (US-PZ-06). `daily_capacity` has one row per day with its `max_jobs_per_day`, and `PUT /capacity/{capacity_date}` sets it from the frontend (AC1). A capacity of `0` means PRINTZ prints nothing that day.

```bash
curl -X PUT localhost:4004/capacity/2026-12-15 -H 'Content-Type: application/json' -d '{ "max_jobs_per_day": 20 }'
# 200 { "capacity_date": "2026-12-15", "max_jobs_per_day": 20, "planned_jobs": 12, "updated_at": "2026-12-10T09:05:00.000Z" }
```

Every new print job, a reprint too, is planned on the first day from today that has fewer planned jobs than its capacity (AC2, `findScheduledDate()` in `src/capacity/dailyCapacity.ts`). That day becomes its `scheduled_date`, in the same transaction that saves the job, so two print orders never take the last place of a day twice. A day without a capacity gets the default of 50, the same as the [seed](#seed), because `scheduled_date` has to point to a `daily_capacity` row. When no day within a year has room, the job is saved without a `scheduled_date`.

Lowering the capacity of a day does not move the jobs that are already planned on it: `planned_jobs` can then be higher than `max_jobs_per_day`, and only new jobs go to a later day. The `expected_ready_date` stays the `required_ready_date` of the print order. Telling the Control Tower that a job is planned after that date (AC3) needs a new exception type in the shared message design first, so it is not built yet.

### Machine breakdown

`POST /scenarios/machine-breakdown` simulates that the printer breaks down (US-PZ-09). Every job the machine still has to print, `QUEUED` or `PRINTING`, is ready `delay_hours` later. A job that waits for its blanks is not on the machine yet, and a printed job is already done, so they keep their date. For every affected job, in one transaction (`src/scenarios/machineBreakdown.ts`):

- a `print_exception` with the reason, `MACHINE_BREAKDOWN`, dimension `TIME` and the new ready date (AC1);
- that date as the job's `expected_ready_date`;
- a `print.delayed` in the outbox, with that date as `revised_date`, so the Control Tower knows the order is late (AC2).

When one write fails, nothing is saved and no event is sent. The response lists every affected order once:

```bash
curl -X POST localhost:4004/scenarios/machine-breakdown -H 'Content-Type: application/json' \
  -d '{ "reason": "Print head of printer 2 broke down", "delay_hours": 24 }'
# 202 { "affected_order_ids": ["8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e"] }
```

The breakdown itself is saved in `machine_breakdown`, also when no job was affected. Until the repair is confirmed the printer is broken down: advancing a `QUEUED` or `PRINTING` job gives `409`, because starting and finishing a print needs the printer. A `PRINTED` job can still be packed. `GET /machine` shows the state of the printer, with the reason and the expected repair (the moment it broke down plus `delay_hours`):

```bash
curl localhost:4004/machine
# 200 { "status": "BROKEN_DOWN", "reason": "Print head of printer 2 broke down",
#       "broke_down_at": "2026-12-15T09:00:00.000Z", "expected_repair_at": "2026-12-16T09:00:00.000Z" }
```

`POST /machine/repair` confirms the repair (AC3, `src/scenarios/machineRepair.ts`): every open breakdown gets `repaired_at`, so printing continues. The jobs keep the new expected ready dates of the breakdown, so the queue shows the new dates. No event is sent: the Control Tower already got a `print.delayed` with the new date per job, and sees printing continue through `print.started` and `print.completed`. When the printer is not broken down, the repair gives `409`.

```bash
curl -X POST localhost:4004/machine/repair
# 200 { "status": "WORKING" }
```

### Failed print

`POST /print-jobs/{print_job_id}/scenarios/print-failed` simulates that one print comes off the machine wrong (US-PZ-10). Only a `PRINTING` job can fail: a job that has not started cannot be printed wrong, and a printed job is already done, so any other status gives `409`. In one transaction (`src/scenarios/printFailed.ts`) the job:

- becomes `FAILED` and gets a `print_exception` with the reason, `PRINT_FAILED` and dimension `QUALITY` (AC1); it has no new date, because the job is printed again instead;
- writes a `print.failed` to the outbox, so the Control Tower shows the quality problem on the order with PRINTZ as the responsible partner (AC2).

When one write fails, the job keeps printing and no event is sent. When two requests fail the same job at once, only the first one counts: SQLite runs one transaction at a time, so the second one finds the job `FAILED` and gets `409`.

```bash
curl -X POST localhost:4004/print-jobs/3f2a8c1e-9b4d-4e7f-a6c5-2d1b0e9f8a7c/scenarios/print-failed \
  -H 'Content-Type: application/json' -d '{ "reason": "The photo is printed blurry" }'
# 202 { "affected_order_ids": ["8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e"] }
```

`POST /print-jobs/{print_job_id}/print-again` puts the failed job back in the queue as a new attempt (AC3, `src/printJobs/printAgain.ts`). The job becomes `QUEUED` again, so the next advance prints it again with a new `print.started`. It keeps its `created_at` and so its place in the queue, because the customer has waited since then. Its `print_exception` stays as the history of the failed attempt. No event is written: the message design has none for this step. Only a `FAILED` job can be printed again; any other status gives `409`.

```bash
curl -X POST localhost:4004/print-jobs/3f2a8c1e-9b4d-4e7f-a6c5-2d1b0e9f8a7c/print-again
# 200 { "print_job_id": "3f2a8c1e-9b4d-4e7f-a6c5-2d1b0e9f8a7c", "status": "QUEUED", ... }
```

The "Print failed" and "Print again" buttons on the queue page follow with the frontend (#171).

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
| `OUTBOX_RELAY_INTERVAL_MS` | Time between two outbox relay rounds, in milliseconds | `500` |
| `OUTBOX_RELAY_BATCH_SIZE` | The most outbox events one round publishes | `100` |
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
