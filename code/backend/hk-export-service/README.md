# hk-export-service

The service for Hong Kong Novelty Goods, the supplier that restocks the warehouse. It will receive restock orders, confirm them with an expected delivery date and dispatch them. See the HK Export section of [products/api-specification.md](../../../products/api-specification.md) for the planned endpoints and events.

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
npm run dev
```

The service will be available at <http://localhost:4006>. Check it with `GET /health`.

### Build for Production

```bash
npm run build
npm start
```

### Docker

From `code/backend`, start HK together with only the services it depends on (RabbitMQ):

```bash
docker compose up --build hk-export-service
```

The `Dockerfile` is a multi-stage build on `node:24-bookworm-slim`, the same as the other services; the final image only contains the compiled `dist/` and production `node_modules`. In Docker Compose, `RABBITMQ_URL` points to the `rabbitmq` service name instead of `localhost`, because inside a container `localhost` is the container itself.

On every start, `entrypoint.sh` runs `prisma migrate deploy` before the server starts. The database lives in the named volume `hk-export-data`, so it survives restarts; `docker compose down -v` removes it.

---

## Project Structure

```text
src/
├── app.ts                  # Express app with /health and the routes, kept separate so tests can import it
├── server.ts               # Loads .env, starts the HTTP server, connects to RabbitMQ and starts the outbox relay
├── generated/prisma/       # Generated Prisma client (git-ignored, created by npm install)
├── consumers/
│   ├── RestockOrderConsumer.ts # Validates restock.ordered messages, saves them as confirmed and writes restock.confirmed to the outbox
│   └── index.ts                # The consumer instances, wired to the HK database
├── lib/
│   ├── RabbitMQConnection.ts   # Connection that retries with backoff and reconnects when lost
│   ├── rabbitmq.ts             # The shared connection and sender; on connect declares the topology, opens the sender and starts consuming
│   ├── live.ts                 # Live updates: the open restock order streams and the message after every saved change
│   └── prisma.ts               # The shared Prisma client for the HK database
├── messaging/
│   ├── topology.ts         # All exchange, queue and routing key names, and declareTopology()
│   ├── consume.ts          # Reads a queue, acks each message only after it is handled and requeues a failed one once after 2 seconds
│   ├── schemas.ts          # zod schemas of the events HK receives and publishes (the shared event contract)
│   ├── EventPublisher.ts   # Validates every event against the schemas before sending it
│   ├── ChannelSender.ts    # Sends events over a RabbitMQ confirm channel and waits for the broker's confirm
│   └── OutboxRelay.ts      # Background job that publishes unpublished outbox events in batches, every half second by default
├── restock/
│   ├── deliveryDate.ts     # Expected delivery date (order date + 14 days) and the revised date after a delay
│   ├── delayRestockOrder.ts    # Saves a dispatch delay, moves the expected delivery date and writes restock.delayed to the outbox; refuses a dispatched order
│   ├── dispatchRestockOrder.ts # Dispatches (part of) an order and writes restock.dispatched and transport.requested to the outbox
│   ├── restockOrderResource.ts # Turns a database row into the SupplierRestockOrder of the API
│   ├── skuDimensions.ts    # Weight and volume of one item per SKU, and the parcel for a quantity
│   └── transportRequest.ts # The HK and warehouse addresses and the transport.requested for DHL
└── routes/
    └── restockOrders.ts    # GET /restock-orders, GET .../stream, GET /restock-orders/:restockOrderId, POST .../dispatch and POST .../scenarios/delay
prisma/
├── schema.prisma           # Database models, see "Database" below
└── migrations/             # SQL migrations, applied with prisma migrate
tests/
├── app.test.ts             # Jest + supertest tests for the app
├── noHttpClients.test.ts   # Fails when an HTTP client is added to package.json (HK-TR004)
├── helpers/
│   ├── connection.ts       # A fake open stream that records what is written to it
│   ├── fakeChannel.ts      # A fake RabbitMQ channel: the test delivers messages and checks the acks and nacks
│   └── testDatabase.ts     # Creates a fresh, migrated SQLite file per test file, and makes outbox writes fail for the rollback tests
├── consumers/
│   └── RestockOrderConsumer.test.ts  # Valid orders saved as CONFIRMED with one restock.confirmed in the outbox and a live update, invalid ones and duplicates not saved, exactly once after a failed save or a redelivery
├── lib/
│   ├── RabbitMQConnection.test.ts  # Retry, reconnect and onConnect tests with a fake broker
│   ├── live.test.ts        # Opens an event stream, messages every open stream, none after closing
│   └── prisma.test.ts      # Tests that the migrations create the tables from the HK ERD
├── messaging/
│   ├── fixtures.ts         # A valid example of every event HK receives and publishes
│   ├── topology.test.ts    # Declare tests with a mocked channel
│   ├── consume.test.ts     # Ack after handling, requeue a failed message once after 2 seconds, drop it after a retry, drop non-JSON messages
│   ├── schemas.test.ts     # Valid events pass, missing or wrong fields fail
│   ├── EventPublisher.test.ts  # Invalid events are logged and not sent
│   ├── ChannelSender.test.ts   # Publishes persistent JSON, resolves on the confirm, rejects on a nack, a close or no channel
│   └── OutboxRelay.test.ts     # Publishes and marks outbox events, keeps them while RabbitMQ is down, confirms 1 and 50 orders within 5 seconds, publishes a delay within 2 seconds, dispatch and delay keep working while RabbitMQ is down and their events are published in order afterwards
├── restock/
│   ├── deliveryDate.test.ts    # + 14 days, also across a year boundary and in a leap year, and + delay days
│   ├── delayRestockOrder.test.ts   # Saved exception, moved date, one valid restock.delayed in the outbox, a second delay, unknown order, live update, dispatched order refused, partly dispatched order delayed, everything rolled back when the outbox write fails
│   ├── dispatchRestockOrder.test.ts  # DISPATCHED with quantity and time, one valid restock.dispatched and transport.requested in the outbox, parcel from the dispatched quantity, partial delivery and its rest, unknown SKU or order, already dispatched order and more than is open refused, everything rolled back when the outbox write fails, live update only after a dispatch
│   └── skuDimensions.test.ts   # All 24 SKUs, parcel = unit × quantity rounded to grams, unknown SKU
└── routes/
    └── restockOrders.test.ts   # List (fields, newest first, pages, 400), detail with exceptions, 404, stream answers as an event stream, dispatch 200 with both messages in the outbox, partial 200, 400 for invalid quantities, 404, 409 and 422, delay 202 with restock.delayed in the outbox, 400 for every invalid field, 404 and 409

data/                       # Local SQLite databases (git-ignored)
entrypoint.sh               # Docker start: runs the migrations, then the server
prisma.config.ts            # Prisma config: schema, migrations and DATABASE_URL
tsconfig.json               # TypeScript config (ESM, NodeNext, src/ → dist/)
jest.config.js              # Jest config for ESM + TypeScript
eslint.config.js            # ESLint config, shared rules plus an HK-only block that blocks HTTP clients
.env.example                # Template for your local .env
```

This service uses native ESM, so relative imports end in `.js` (TypeScript resolves `./app.js` to `app.ts`).

---

## Communication with other services

HK only talks to other services through its own API and RabbitMQ. It has no HTTP client and never calls another service directly (US-HK-14). This keeps HK independent: it starts and keeps working when the warehouse, PRINTZ or DHL is down.

This is not only an agreement: lint and a test enforce it (HK-TR004), so CI fails when someone adds an HTTP call anyway.

- `npm run lint` fails on importing `axios`, `node-fetch`, `undici`, `got`, `http`, `https`, `node:http` or `node:https`, and on using `fetch`. The rules are in the HK-only block at the end of `eslint.config.js`.
- `tests/noHttpClients.test.ts` fails when one of those HTTP clients is added to `package.json`, before anyone imports it.

When you need data from another service, subscribe to its events on RabbitMQ instead.

### RabbitMQ topology

Following the RabbitMQ setup in the API Message Design ([products/api-message-design.md](../../../products/api-message-design.md#rabbitmq-setup)), all services share one `topic` exchange, `gifts4u.events`, with the `event_type` as routing key. Every service declares its own queues and only binds the messages it needs. All names live in [src/messaging/topology.ts](src/messaging/topology.ts).

| Direction | Routing key | Queue |
| --- | --- | --- |
| Receives from the warehouse | `restock.ordered` | `hk-export.restock-orders` (durable) |
| Publishes | `restock.confirmed`, `restock.dispatched`, `restock.delayed`, `transport.requested` | None: each receiving service declares its own queue |

HK declares the exchange, its queue and the binding after every (re)connect. Declaring is safe to repeat: it only creates what is missing, so the topology comes back after RabbitMQ restarts without its data.

### Event contract

Every event HK publishes is checked against the shared event contract from the API Message Design before it is sent (US-HK-14 AC2). The contract is written as [zod](https://zod.dev) schemas in [src/messaging/schemas.ts](src/messaging/schemas.ts): the envelope (`event_id`, `event_type`, `event_version`, `occurred_at`, `producer`, `correlation_id`, `causation_id`, `data`) and the `data` of each HK event.

Where the design fixes a value for HK, the schemas check it too: `producer` is `HK_EXPORT`, a delay is a `DISPATCH_DELAY` with a `revised_date`, transport is always `SUPPLIER_TO_WAREHOUSE` for a `RESTOCK_ORDER`, and `correlation_id` is the restock order the event is about.

`EventPublisher.publish()` sends a valid event to `gifts4u.events` with its `event_type` as routing key. An invalid event is not published; HK logs it with every field that is wrong:

```text
Not publishing restock.delayed: it does not match the event contract
✖ Invalid input: expected "HK_EXPORT"
  → at producer
```

When the API Message Design changes, update the schemas and the examples in `tests/messaging/fixtures.ts` together.

### Receiving restock orders

HK consumes `restock.ordered` from its queue `hk-export.restock-orders` (US-HK-01). Extra restock orders from the Control Tower arrive the same way: the Control Tower sends `restock.extra.requested` to the warehouse, which answers with a `restock.ordered` with `trigger_type` `MANUAL`.

`RestockOrderConsumer` first checks every message against `RestockOrderedEvent` in [src/messaging/schemas.ts](src/messaging/schemas.ts): the full envelope with `producer` `WAREHOUSE`, a `sku`, a whole `quantity_ordered` of at least 1, a `trigger_type`, a `requested_delivery_date`, an `action_id` when the order is `MANUAL`, and `correlation_id` = `restock_order_id`. For a valid message it saves a `supplier_restock_order`:

- status `CONFIRMED`, because HK confirms an order as soon as it arrives (HK-FR002)
- `expected_delivery_date` = the moment HK received it + 14 days, calculated in `src/restock/deliveryDate.ts`

An invalid message is not saved (US-HK-01 AC3). HK logs its `event_id`, `restock_order_id` and every field that is wrong:

```text
Rejected restock order (event_id 5f0c3a52-..., restock_order_id aaaaaaaa-...): it does not match the event contract
✖ Too small: expected number to be >=1
  → at data.quantity_ordered
```

The message is acknowledged only after it is saved, so it is not lost when HK stops halfway; RabbitMQ then delivers it again. A restock order that arrives twice is ignored: `restock_order_id` is the primary key. Together this processes every restock order exactly once (US-HK-11):

| What happens | What HK does with the message |
| --- | --- |
| Saved | Acknowledged |
| Invalid (breaks the contract) | Logged and acknowledged: it would fail the same way every time |
| Not JSON | Logged and dropped without requeueing, for the same reason |
| Saving fails, e.g. the database is briefly unavailable | Requeued once after 2 seconds, so the problem has time to pass before RabbitMQ delivers it again |
| Saving fails again on that redelivery | Logged and dropped, so it can never loop |
| HK crashes before the commit | Not acknowledged, so RabbitMQ delivers it again after the restart and HK saves it then |
| HK crashes after the commit but before the ack | Delivered again after the restart and ignored as a duplicate: still one order and one `restock.confirmed` |

RabbitMQ marks a message that was delivered before as `redelivered`; `consume.ts` uses that flag to retry only once. A message that is redelivered after a crash therefore has no retry left: when saving it fails too, it is dropped.

RabbitMQ delivers a requeued message again right away, so `consume.ts` waits `DEFAULT_RETRY_DELAY_MS` (2 seconds) before it requeues. Without that wait the retry would only help when the problem is already gone. The queue waits meanwhile, because HK handles one message at a time; for a short problem that is fine.

**Try it yourself.** The warehouse does not publish `restock.ordered` on `gifts4u.events` yet, so publish one by hand. Start HK and RabbitMQ (`docker compose up --build hk-export-service` in `code/backend`), then:

```bash
docker compose exec rabbitmq rabbitmqadmin publish exchange=gifts4u.events routing_key=restock.ordered \
  payload='{"event_id":"5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11","event_type":"restock.ordered","event_version":1,"occurred_at":"2026-12-02T10:00:00Z","producer":"WAREHOUSE","correlation_id":"aaaaaaaa-1111-4111-8111-111111111111","data":{"restock_order_id":"aaaaaaaa-1111-4111-8111-111111111111","sku":"MUG-WHT-330ML-001","quantity_ordered":50,"trigger_type":"AUTOMATIC","requested_delivery_date":"2026-12-16T10:00:00Z"}}'
docker compose logs hk-export-service
```

The log shows `Restock order aaaaaaaa-... saved as CONFIRMED (AUTOMATIC, 50 × MUG-WHT-330ML-001)`. Change `quantity_ordered` to `0` (and the IDs, or it is ignored as a duplicate) to see an order being rejected. You can also publish from the RabbitMQ management UI (<http://localhost:15672>, `guest` / `guest`): **Exchanges > gifts4u.events > Publish message**, routing key `restock.ordered`.

### Publishing events (outbox)

HK never publishes straight to RabbitMQ from where something happens. It uses the outbox pattern from the API Message Design ([Reliability](../../../products/api-message-design.md#reliability)), so no event is lost when RabbitMQ is down:

1. The event is saved in the `outbox_event` table in the same transaction as the data it is about. For a new restock order, `RestockOrderConsumer` saves the order and its `restock.confirmed` together (US-HK-02 AC2), so there is never a confirmed order without its event. A duplicate order rolls back both.
2. `OutboxRelay` runs every `OUTBOX_RELAY_INTERVAL_MS` (500 ms by default). It reads up to `OUTBOX_RELAY_BATCH_SIZE` rows without `published_at` (100 by default), oldest first, sends each through `EventPublisher` (so it is checked against the [event contract](#event-contract)) and sets `published_at` only after RabbitMQ has confirmed it.
3. `ChannelSender` publishes on a confirm channel. It fails when RabbitMQ is not connected, when it nacks the event, or when the connection drops before the confirm arrives. The relay then stops that round and the events stay in the outbox until a later round. It logs this once, not every round.

An event can arrive twice: when the connection drops after RabbitMQ received it but before the confirm reached HK, the relay sends it again. Consumers skip duplicates by `event_id` (API Message Design, Reliability).

The `restock.confirmed` has `correlation_id` = `restock_order_id` and `causation_id` = the `event_id` of the `restock.ordered` it answers, with the `sku`, `quantity_ordered` and `expected_delivery_date` of the order in `data`.

An outbox event that breaks the contract is logged every round and stays unpublished. That can only happen through a bug in HK, so it stays visible until it is fixed; the events after it are still published.

**Try it yourself.** Nothing in GIFTS-4-U binds `restock.confirmed` yet, so make a queue to catch it, publish a restock order as in [Receiving restock orders](#receiving-restock-orders) and read the queue:

```bash
docker compose exec rabbitmq rabbitmqadmin declare queue name=try.restock-confirmed durable=false
docker compose exec rabbitmq rabbitmqadmin declare binding source=gifts4u.events destination=try.restock-confirmed routing_key=restock.confirmed
# publish the restock.ordered from "Receiving restock orders" here
docker compose exec rabbitmq rabbitmqadmin get queue=try.restock-confirmed count=1 ackmode=ack_requeue_false
docker compose exec rabbitmq rabbitmqadmin delete queue name=try.restock-confirmed
```

The payload is the `restock.confirmed` for your order.

### When RabbitMQ is down

No HK event is lost when RabbitMQ is down (US-HK-10):

- **One transaction (AC1).** A dispatch saves the order, `restock.dispatched` and `transport.requested` together, and a delay saves the exception, the new date and `restock.delayed` together. When writing the outbox fails, everything is rolled back, so there is never a change without its event or the other way around.
- **HK keeps working (AC2).** The API only writes to the database, never to RabbitMQ, so `POST .../dispatch` and `POST .../scenarios/delay` still answer `200` and `202`. Their events stay pending: `published_at` is empty.
- **Sent in order afterwards (AC3).** HK reconnects by itself (see [Startup and RabbitMQ](#startup-and-rabbitmq)). The first relay round after that publishes the pending events oldest first and sets `published_at`, which means sent.

The relay only sorts on `created_at`. `restock.dispatched` and `transport.requested` of one dispatch are saved at the same moment, so `transport.requested` gets a `created_at` 1 ms later: otherwise their order would depend on how SQLite happens to read the rows. The time inside the events (`dispatched_at`, `occurred_at`) stays the same.

**Try it yourself.** Stop RabbitMQ, dispatch or delay an order as in [Endpoints](#endpoints), and list the pending events:

```bash
docker compose stop rabbitmq
# dispatch or delay a restock order here: HK still answers 200 or 202
docker compose exec hk-export-service node -e 'const db = new (require("better-sqlite3"))(process.env.DATABASE_URL.replace("file:", "")); console.table(db.prepare("SELECT event_type, created_at, published_at FROM outbox_event WHERE published_at IS NULL ORDER BY created_at").all())'
docker compose start rabbitmq
```

Wait until `/health` shows `"broker":"connected"` (up to about 30 seconds) and run the `node -e` line again: the list is empty, because every event was sent. Measured in Docker: a dispatch of 20 items and a delay while RabbitMQ was down left `restock.dispatched`, `transport.requested` and `restock.delayed` pending; 17 seconds after RabbitMQ started, HK was connected and all three were published within 20 ms, in that order.

### Confirming within 5 seconds

A restock order is confirmed within 5 seconds, also when 50 arrive at once (US-HK-03). With the defaults, a confirmation waits about one relay round of 500 ms, and 50 confirmations fit in one round of 100. A larger interval or a smaller batch size makes HK slower, so keep `OUTBOX_RELAY_INTERVAL_MS` well below 5000 (and at 500 or less for scenarios, see below) and `OUTBOX_RELAY_BATCH_SIZE` at 50 or more.

**Try it yourself.** The tests receive 1 and 50 restock orders with the default settings and check that every `restock.confirmed` is published within 5 seconds:

```bash
npm test -- tests/messaging/OutboxRelay.test.ts
```

Measured in Docker, from publishing `restock.ordered` until `restock.confirmed` arrived: 1 order took 55 to 624 ms, 50 orders at once took at most 1314 ms. These numbers were measured with the earlier interval of 1 second.

### Publishing a scenario within 2 seconds

A scenario, such as a delay through `POST /restock-orders/:restockOrderId/scenarios/delay`, is published within 2 seconds after the button is clicked (US-HK-09). The event is saved in the outbox right away, so the time is the wait for the next relay round.

That wait is usually less than one interval, but it can be almost two: a round is skipped while the previous one is still busy, so that no event is sent twice. With the earlier interval of 1 second, one of 10 delays measured in Docker took 1813 ms, too close to the limit. That is why the default is 500 ms: even after a skipped round, an event waits about 1 second. Keep `OUTBOX_RELAY_INTERVAL_MS` at 500 or less.

Measured in Docker with 500 ms, from saving the delay until RabbitMQ confirmed `restock.delayed` (`published_at` - `created_at` of the outbox row): 20 delays took 30 to 481 ms, 259 ms on average.

**Try it yourself.** One test posts a delay with the default settings and checks that `restock.delayed` is published within 2 seconds; another fails when the default interval is raised above 500 ms:

```bash
npm test -- tests/messaging/OutboxRelay.test.ts
```

---

## Startup and RabbitMQ

HK starts without any other service running (US-HK-12). The HTTP server starts first, then the service connects to RabbitMQ in the background:

- When RabbitMQ is not reachable yet, HK does not crash but retries with a growing wait: 1s, 2s, 4s, ... up to 30s between attempts.
- When an open connection is lost, HK starts reconnecting the same way.
- After connecting, HK declares its exchange and queues (see [RabbitMQ topology](#rabbitmq-topology)), opens the channel it publishes on and then starts consuming its queue. If that fails, the attempt counts as failed and HK retries.
- The outbox relay starts right away; until HK is connected, events wait in the outbox (see [Publishing events](#publishing-events-outbox)).
- `/health` keeps responding the whole time and shows the connection in `broker`.

RabbitMQ can take around 30 seconds to start, so a few failed attempts in the log right after `docker compose up` are normal.

---

## Database

HK has its own SQLite database (US-HK-13), managed with Prisma. No other service connects to it: they get HK's data through its API and events. The tables follow the HK ERD ([products/erd.md](../../../products/erd.md)):

| Table | Contents |
| --- | --- |
| `supplier_restock_order` | Restock orders received from the warehouse. `restock_order_id` comes from the `restock.ordered` event, so the same order can't be stored twice |
| `dispatch_exception` | Simulated dispatch delays per restock order, with the reason, problem dimension and revised delivery date |
| `outbox_event` | Events waiting to be published to RabbitMQ (outbox pattern), so none are lost when the broker is down |

A restock order is `CONFIRMED` as soon as it arrives, then `PARTIALLY_DISPATCHED` or `DISPATCHED`. A delay is not a status but a `dispatch_exception` row, because a delayed order can still be dispatched.

After changing `prisma/schema.prisma`, create a new migration with `npm run prisma:migrate -- --name <short-description>`.

---

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Always returns `200` while the service runs, with `{ "status": "ok", "service": "hk-export-service", "environment": "development", "broker": "connected" }`. `broker` is `"disconnected"` while HK is (re)connecting to RabbitMQ |
| `GET` | `/restock-orders` | All restock orders, newest first, as `{ "data": [...], "page": 1, "page_size": 25, "total": 2 }`. Optional `page` and `page_size` (whole numbers of at least 1; defaults 1 and 25). An invalid value gives `400` `VALIDATION_FAILED` |
| `GET` | `/restock-orders/stream` | Server-Sent Events: `data: restock-orders-changed` every time a restock order was saved, dispatched or delayed. See [Live updates](#live-updates) |
| `GET` | `/restock-orders/:restockOrderId` | One restock order with its `exceptions`. `404` `NOT_FOUND` for an unknown id |
| `POST` | `/restock-orders/:restockOrderId/dispatch` | Body `{ "quantity_dispatched": 50 }`. Adds `quantity_dispatched` to the order and sets `dispatched_at`; the order becomes `PARTIALLY_DISPATCHED` while part of it is still open and `DISPATCHED` when all is sent. Writes a `restock.dispatched` and a `transport.requested` to the outbox and returns the order. `400` `VALIDATION_FAILED` for a missing or invalid quantity, `404` `NOT_FOUND` for an unknown id, `409` `CONFLICT` for an order that is already fully dispatched, `422` `BUSINESS_RULE_VIOLATED` for more than is still open |
| `POST` | `/restock-orders/:restockOrderId/scenarios/delay` | Body `{ "reason": "Container ship delayed", "problem_dimension": "TIME", "delay_days": 5 }`. Saves a `DISPATCH_DELAY` exception, moves `expected_delivery_date` by `delay_days`, writes a `restock.delayed` to the outbox and returns `202` with the order. `400` `VALIDATION_FAILED` for a missing or invalid field (`delay_days` below 1 included), `404` `NOT_FOUND` for an unknown id, `409` `CONFLICT` for an order that is already fully dispatched |

The endpoints follow the HK Export section of [products/api-specification.md](../../../products/api-specification.md#hk-export). Each order is a `SupplierRestockOrder`: the `supplier_restock_order` columns in `snake_case` plus `exceptions` with its `dispatch_exception` rows. Dates are ISO 8601 in UTC, and `dispatched_at` is `null` until the order is dispatched:

```json
{
  "restock_order_id": "aaaaaaaa-1111-4111-8111-111111111111",
  "sku": "MUG-WHT-330ML-001",
  "quantity_ordered": 50,
  "quantity_dispatched": 0,
  "status": "CONFIRMED",
  "expected_delivery_date": "2026-12-21T10:00:00.000Z",
  "created_at": "2026-12-07T10:00:00.000Z",
  "dispatched_at": null,
  "exceptions": []
}
```

Errors use the format of the API specification: `{ "error": { "code": "NOT_FOUND", "message": "..." } }`.

The frontend reaches these endpoints through the API gateway, under `/api/hk-export` (for example `GET http://localhost:3000/api/hk-export/restock-orders`). The gateway also handles CORS, so HK itself needs no CORS setup.

**Try it yourself.** Start HK, RabbitMQ and the gateway from `code/backend`, publish a restock order as in [Receiving restock orders](#receiving-restock-orders), then:

```bash
docker compose up --build -d hk-export-service
docker compose up --build -d --no-deps api-gateway-service   # --no-deps: the gateway's other upstreams are not needed for HK
curl http://127.0.0.1:3000/api/hk-export/restock-orders
curl http://127.0.0.1:3000/api/hk-export/restock-orders/aaaaaaaa-1111-4111-8111-111111111111
curl -X POST -H "Content-Type: application/json" -d '{"quantity_dispatched":50}' \
  http://127.0.0.1:3000/api/hk-export/restock-orders/aaaaaaaa-1111-4111-8111-111111111111/dispatch
```

The dispatch returns the order with `"status": "DISPATCHED"`. Send `{"quantity_dispatched":20}` instead to see `"PARTIALLY_DISPATCHED"`, then `30` for the rest. To see the `restock.dispatched` event and the `transport.requested` command, catch them in a queue as in [Publishing events](#publishing-events-outbox), with routing keys `restock.dispatched` and `transport.requested`. Run the same `POST` again to see the `409` for an order that is already dispatched.

### Dispatching a restock order

`dispatchRestockOrder` updates the order and writes two messages to the outbox, all in one transaction, so there is never a dispatched order without its messages:

- `restock.dispatched` (US-HK-04 AC1) with `quantity_ordered`, `quantity_dispatched`, `is_partial` and `dispatched_at`
- `transport.requested` for DHL (US-HK-04 AC2), built in `src/restock/transportRequest.ts`

| Field | Value |
| --- | --- |
| `request_id` | A new uuid per dispatch |
| `leg`, `reference_type` | `SUPPLIER_TO_WAREHOUSE`, `RESTOCK_ORDER` |
| `reference_id` | The `restock_order_id` (also the `correlation_id`) |
| `origin` | HK: 12 Nathan Road, 999077 Hong Kong, `HK` |
| `destination` | The GIFTS-4-U warehouse: Industrieweg 1, 4301 AA Zierikzee, `NL` |
| `parcel` | Weight and volume of one item × `quantity_dispatched` |
| `is_priority` | `false` |
| `requested_pickup_date` | The `dispatched_at`: DHL may pick it up right away |

The weight and volume of one item per SKU are in `src/restock/skuDimensions.ts`, for the 24 SKUs of the [fixed list](../../../products/api-message-design.md#skus). The documents fix no weights, volumes or addresses, so these are estimates. The weight is rounded to grams. An order with a SKU outside the list cannot be dispatched: `dispatchRestockOrder` throws, the endpoint returns `500` and nothing is saved.

An order that is already fully `DISPATCHED` is refused (US-HK-04 AC3): `dispatchRestockOrder` returns `ALREADY_DISPATCHED` before it writes anything, so the order stays as it is and no `restock.dispatched` or `transport.requested` is sent again. The endpoint answers `409` `CONFLICT`. Every order starts as `CONFIRMED` in HK, so this is the only state that can be refused.

#### Partial deliveries

HK can send less than ordered and the rest later (US-HK-05). The order keeps the total sent so far in `quantity_dispatched`, while both messages describe only this shipment, because the warehouse adds each delivery to its stock. For an order of 50, sent as 20 and later 30:

| | 1st shipment (20) | 2nd shipment (30) |
| --- | --- | --- |
| Order `status` | `PARTIALLY_DISPATCHED` | `DISPATCHED` |
| Order `quantity_dispatched` | 20 | 50 (the total) |
| `restock.dispatched` `quantity_dispatched` | 20 | 30 (this shipment) |
| `restock.dispatched` `is_partial` | `true` | `false`: nothing is open any more |
| `restock.dispatched` `problem_dimension` | `QUANTITY` | left out |
| `transport.requested` `parcel` | 20 items | 30 items |

`dispatched_at` is the time of the latest shipment.

A partial delivery is a quantity problem, so its `restock.dispatched` has `problem_dimension: QUANTITY` (US-HK-08 AC3), the same category field a delay has in its `exception`. A shipment that completes the order, also when everything is sent at once, has no problem and leaves the field out. The field is optional in the [API Message Design](../../../products/api-message-design.md#restockdispatched-event), so consumers that don't know it ignore it. The event contract refuses `QUANTITY` on a full dispatch and a partial delivery without it, so HK can't publish the wrong category.

#### Invalid quantities

A dispatch with an invalid quantity is refused and nothing is saved or sent (US-HK-05 AC4):

| Request | Answer |
| --- | --- |
| `quantity_dispatched` missing, 0, negative, not a whole number or text | `400` `VALIDATION_FAILED` with the zod message, checked in the route before the database is read |
| More than is still open (ordered minus already dispatched) | `422` `BUSINESS_RULE_VIOLATED`: `You can dispatch at most 30 items.` (the message of the use case) |

Exactly what is still open is a normal dispatch of the rest. Together with the `409`, this makes sure that in total never more than ordered is dispatched.

### Delaying a restock order

The HK employee can report that a restock order leaves later (US-HK-07), through `POST /restock-orders/:restockOrderId/scenarios/delay` with a `reason`, a `problem_dimension` (`QUANTITY`, `QUALITY` or `TIME`) and `delay_days`. `delayRestockOrder` writes three things in one transaction, so there is never a delay without its event:

- a `dispatch_exception` with `exception_type` `DISPATCH_DELAY`, the `problem_dimension`, the `reason` and the `revised_delivery_date` (AC1)
- the new `expected_delivery_date` on the order: the current one + `delay_days`, calculated in `src/restock/deliveryDate.ts`. A second delay adds to the date of the first one
- a `restock.delayed` in the outbox (AC2) with the `restock_order_id`, the `sku` and an `exception` with `exception_type`, `problem_dimension`, `reason` and the new date as `revised_date`

The endpoint answers `202` with the order, its new `expected_delivery_date` and all its `exceptions`, or `404` `NOT_FOUND` for an unknown id. The frontend turns the date the employee picks into `delay_days` (CODE-HK-25).

```bash
curl -X POST -H "Content-Type: application/json" \
  -d '{"reason":"Container ship delayed","problem_dimension":"TIME","delay_days":5}' \
  http://127.0.0.1:3000/api/hk-export/restock-orders/aaaaaaaa-1111-4111-8111-111111111111/scenarios/delay
```

To see the `restock.delayed` event, catch it in a queue as in [Publishing events](#publishing-events-outbox), with routing key `restock.delayed`.

#### Refused delays

A delay can only move the delivery date later (US-HK-07 AC3). These requests are refused and change nothing: no exception, no new date, nothing in the outbox and no live update.

| Request | Answer |
| --- | --- |
| `delay_days` missing, 0, negative (an earlier date), not a whole number or text | `400` `VALIDATION_FAILED` with the zod message; for a number below 1 it says "a delay can only move the delivery date later" |
| `reason` missing or empty | `400` `VALIDATION_FAILED` |
| `problem_dimension` missing or not `QUANTITY`, `QUALITY` or `TIME` | `400` `VALIDATION_FAILED` |
| An order that is already fully `DISPATCHED` | `409` `CONFLICT`: it has left HK, so it can't be delayed any more |

The body is checked in the route before the database is read. A `PARTIALLY_DISPATCHED` order can still be delayed, because the rest has not left yet.

```bash
# 400: a negative delay_days would make the date earlier
curl -X POST -H "Content-Type: application/json" \
  -d '{"reason":"Container ship delayed","problem_dimension":"TIME","delay_days":-3}' \
  http://127.0.0.1:3000/api/hk-export/restock-orders/aaaaaaaa-1111-4111-8111-111111111111/scenarios/delay
```

### Live updates

The restock order table in the HK frontend shows new and changed restock orders without a page reload (US-HK-06 AC2). It works the same way as the Control Tower overview: `GET /restock-orders/stream` keeps the connection open as Server-Sent Events, and every time HK saved a change it sends one message that only says something changed:

```text
data: restock-orders-changed
```

The frontend then reloads the list with `GET /restock-orders`. Because the message carries no data, a dropped connection loses nothing: the browser's `EventSource` reconnects by itself and the next message reloads the full list.

[src/lib/live.ts](src/lib/live.ts) keeps the open streams in memory (observer pattern). A message is sent after:

- a new restock order was saved by `RestockOrderConsumer`, not for a duplicate
- a dispatch, which changes the status and `quantity_dispatched`
- a delay, which changes the `expected_delivery_date`

A refused request (`400`, `404`, `409`, `422`) changes nothing and sends nothing. The streams live in the memory of one HK instance, which is enough for this simulation.

Open the stream in one terminal and publish a restock order (see [Receiving restock orders](#receiving-restock-orders)) or dispatch one in another:

```bash
curl -N http://127.0.0.1:3000/api/hk-export/restock-orders/stream
```

---

## Environment Variables

Configuration is read from a `.env` file in the service folder, loaded via `import 'dotenv/config'` as the very first import in `src/server.ts`. `.env` is git-ignored, so each developer keeps their own copy. Create it from the committed template:

```bash
cp .env.example .env
```

| Variable | Description | Default if unset |
| --- | --- | --- |
| `DATABASE_URL` | The HK SQLite database. The only database HK connects to | `file:./data/database.sqlite` |
| `RABBITMQ_URL` | AMQP URL of the message broker | `amqp://guest:guest@localhost:5672` |
| `OUTBOX_RELAY_INTERVAL_MS` | Time between outbox relay rounds, in milliseconds. Keep it at 500 or less (US-HK-09) | `500` |
| `OUTBOX_RELAY_BATCH_SIZE` | The most outbox events one round publishes | `100` |
| `PORT` | Port the service listens on | `4006` |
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
npm run prisma:migrate   # Apply migrations, or create one after a schema change
npm run prisma:generate  # Regenerate the Prisma client
npm run prisma:studio    # Browse the database in the browser
```

---

## License

MIT
