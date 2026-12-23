# webshop-service

The service behind the GIFTS-4-U webshop. It serves the catalogue of the six products (WS-FR001) from its own database and receives the warehouse's stock changes through RabbitMQ (WS-TR003). `POST /orders` is still the proof of concept from the starter: it publishes the order to the `orders` exchange in RabbitMQ. See the Webshop section of [products/api-specification.md](../../../products/api-specification.md) for the endpoints and [products/api-message-design.md](../../../products/api-message-design.md) for the messages.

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
npm run prisma:migrate # creates data/database.sqlite with the tables and the products
npm run dev
```

The service will be available at <http://localhost:4002>. Check it with `GET /health` and `GET /products`.

### Build for Production

```bash
npm run build
npm start
```

### Docker

From `code/backend`, start the webshop together with only the services it depends on (RabbitMQ), or with the gateway and the frontend:

```bash
docker compose up --build webshop-service
docker compose up --build webshop-frontend   # also starts the API gateway; the shop is on http://localhost:8081
```

The `Dockerfile` is a multi-stage build on `node:24-bookworm-slim`, the same as the other services; the final image only contains the compiled `dist/` and production `node_modules`. In Docker Compose, `RABBITMQ_URL` points to the `rabbitmq` service name instead of `localhost`, because inside a container `localhost` is the container itself.

On every start the container runs `prisma migrate deploy` before the server starts. The database lives in the named volume `webshop-data`, so it survives restarts; `docker compose down -v` removes it.

---

## Project Structure

```text
src/
├── app.ts                  # Express app: /health, /products and /orders, kept separate so tests can import it
├── server.ts               # Loads .env, starts the HTTP server, then connects to RabbitMQ in the background
├── generated/prisma/       # Generated Prisma client (git-ignored, created by npm install)
├── consumers/
│   ├── StockLevelConsumer.ts   # Validates stock.level_changed messages and saves the available stock of the product
│   └── index.ts                # The consumer instance, wired to the webshop database
├── lib/
│   ├── RabbitMQConnection.ts   # Connection that retries with backoff and reconnects when lost
│   ├── consumerConnection.ts   # The shared connection; on connect declares the topology and starts consuming
│   ├── RabbitMQPublisher.ts    # Publisher for the order proof of concept (orders exchange)
│   ├── rabbitmq.ts             # The shared order publisher
│   ├── prisma.ts               # The shared Prisma client for the webshop database
│   ├── pagination.ts           # page and page_size from the query string
│   └── errors.ts               # NotFoundError and ValidationError
├── messaging/
│   ├── topology.ts         # All exchange, queue and routing key names, and declareTopology()
│   ├── consume.ts          # Reads a queue and acks each message only after it is handled
│   └── schemas.ts          # zod schema of the stock.level_changed event the webshop receives
├── middleware/
│   └── errorHandling.ts    # Turns errors into the error format of the API specification
├── routes/
│   ├── orders.ts           # POST /orders (proof of concept)
│   └── products.ts         # GET /products and GET /products/:sku
├── services/
│   ├── OrderService.ts     # Order proof of concept
│   ├── ProductService.ts   # Reads the catalogue from the database
│   └── index.ts            # The service instances, wired to their real dependencies
└── types/index.ts          # Shared types
prisma/
├── schema.prisma           # Database model, see "Database" below
└── migrations/             # SQL migrations, applied with prisma migrate. They also insert the 24 SKUs of the catalogue
tests/
├── app.test.ts             # Jest + supertest tests for the app
├── helpers/testDatabase.ts # Creates a fresh, migrated SQLite file per test file
├── consumers/              # Stock saved, unknown SKUs and invalid messages
├── integration/            # Stock within 30 seconds through a real RabbitMQ, only with RABBITMQ_TEST_URL
├── lib/                    # Retry and reconnect with a fake broker, the migrations, the six products and the order tables
├── messaging/              # Topology, consume and schema tests, and a valid example event in fixtures.ts
├── routes/                 # HTTP layer of /products and /orders with a fake service
└── services/               # The catalogue from a test database

data/                       # Local SQLite databases (git-ignored)
prisma.config.ts            # Prisma config: schema, migrations and DATABASE_URL
tsconfig.json               # TypeScript config (ESM, NodeNext, src/ → dist/)
jest.config.js              # Jest config for ESM + TypeScript
eslint.config.js            # ESLint config, the shared rules
.env.example                # Template for your local .env
```

This service uses native ESM, so relative imports end in `.js` (TypeScript resolves `./app.js` to `app.ts`).

---

## Database

The webshop has its own SQLite database that only this service connects to (WS-TR002). Its tables are the entities of the webshop ERD in [products/erd.md](../../../products/erd.md), plus the outbox:

| Table | Contents |
| --- | --- |
| `product` | The catalogue with the cached stock, see below |
| `customer` | Accounts and guests. `password_hash` is `NULL` for a guest |
| `order` | Orders with their payment and delivery address. The total and the priority follow from the items and the customer, so they are not stored |
| `order_item` | One product of an order, with the price at that moment and the personalisation |
| `return_request` | Returns of an order item. `resolution` is `NULL` until the return is assessed |
| `customer_notification` | Messages to the customer about an order. `sent_at` is `NULL` until the message is sent |
| `outbox_event` | Messages for RabbitMQ, saved together with their data. `published_at` is `NULL` until the message is sent |

Only `product` is used so far. The other tables are filled by the stories for checkout, returns and notifications. The allowed values of the enum columns are in [prisma/schema.prisma](prisma/schema.prisma); SQLite stores them as text and Prisma checks them.

The columns of `product`:

| Column | Meaning |
| --- | --- |
| `sku` | Primary key, the same SKUs as the warehouse inventory, for example `MUG-WHT-330ML-001` |
| `name`, `description`, `unit_price` | The catalogue data the webshop owns |
| `cached_stock_level` | The available stock (on hand minus reserved) as the warehouse last reported it |
| `stock_updated_at` | The `occurred_at` of the event the stock comes from. `NULL` until the warehouse has reported the stock of this product |

The catalogue is fixed at six products (WS-FR001). Every colour and size is its own SKU with its own stock, so the table has the 24 SKUs of the [fixed list](../../../products/api-message-design.md#skus); the name, description and price are the same for every SKU of a product. The SKUs are inserted by the migrations, like the partners of the Control Tower. Every database has them from the start, in tests too, and a restart does not touch the stock.

---

## Communication with other services

The webshop only talks to other services through RabbitMQ, and keeps what it receives in its own database: it never calls another service directly and never reads another service's database (WS-TR003). This keeps the webshop independent: it starts and keeps showing the stock it has when the warehouse or RabbitMQ is down.

### The API gateway

The browser never calls this service directly: the frontend calls the API gateway, which forwards `/api/webshop/*` to this service and removes the prefix, so `GET /api/webshop/products` becomes `GET /products`. The gateway takes the URL of this service from `WEBSHOP_SERVICE_URL`. When this service is down, the gateway answers `502 UNAVAILABLE`.

### RabbitMQ topology

Following the RabbitMQ setup in the API Message Design ([products/api-message-design.md](../../../products/api-message-design.md#rabbitmq-setup)), all services share one `topic` exchange, `gifts4u.events`, with the `event_type` as routing key. Every service declares its own queues and only binds the messages it needs. All names live in [src/messaging/topology.ts](src/messaging/topology.ts).

| Direction | Routing key | Queue |
| --- | --- | --- |
| Receives from the warehouse | `stock.level_changed` | `webshop.stock-levels` (durable) |

The webshop declares the exchange, its queue and the binding after every (re)connect. Declaring is safe to repeat: it only creates what is missing, so the topology comes back after RabbitMQ restarts without its data. The queue is durable, so stock changes sent while the webshop is down wait for it and are applied when it starts again.

The order proof of concept still publishes to the separate `orders` fanout exchange of the starter code. That is not part of this topology and not changed by the catalogue.

### Startup and RabbitMQ

The catalogue is served from the webshop's own database, so the service starts without RabbitMQ. `server.ts` starts the HTTP server first and connects to RabbitMQ in the background, retrying with backoff and reconnecting when the connection drops. Until it is connected the webshop shows the stock it has. `GET /health` always answers `200` while the service runs and shows the state of the connection in `broker` (`connected` or `disconnected`).

---

## Receiving stock changes (WS-TR003)

The webshop consumes `stock.level_changed` from its queue `webshop.stock-levels`. The warehouse sends it after every change of the stock of a SKU, with the whole stock of that SKU, not a difference.

`StockLevelConsumer` first checks every message against `StockLevelChangedEvent` in [src/messaging/schemas.ts](src/messaging/schemas.ts): the full envelope with `producer` `WAREHOUSE` and `event_version` 1, and in `data` a `sku`, whole non-negative quantities, and a `quantity_available` that equals `quantity_on_hand` minus `quantity_reserved`. For a valid message it saves `quantity_available` as `cached_stock_level` and the `occurred_at` as `stock_updated_at` of that product, in one update.

- **No duplicates to filter.** The event holds the whole stock, so applying it twice gives the same result. That is why the webshop does not keep a list of processed `event_id`s (API Message Design, Reliability): there is nothing a duplicate could break.
- **Unknown SKUs are ignored.** The catalogue is fixed, so a `stock.level_changed` for another SKU is logged and dropped.
- **Invalid messages are not saved.** The webshop logs the `event_id`, the `sku` and every field that is wrong, and acks the message. A message that is not JSON is logged and dropped. When saving fails, the message is put back once after 2 seconds; when it fails again it is logged and dropped. The next stock change of that SKU corrects the stock.

```text
Rejected stock level (event_id 5f0c3a52-..., sku MUG-WHT-330ML-001): it does not match the event contract
✖ Too small: expected number to be >=0
  → at data.quantity_available
```

The message is acknowledged only after the stock is saved, and one message is handled at a time, so stock changes are applied in the order they arrive.

### How fast the stock follows (WS-NFR001)

The stock in the webshop may be at most 30 seconds behind the warehouse. Every saved stock change logs how long after the change it was saved, and gives a warning above 30 seconds:

```text
Stock of MUG-WHT-330ML-001 saved: 180 available, 0.4 s after it changed (event_id 5f0c3a52-...)
Stock of MUG-WHT-330ML-001 was saved 31.0 s after it changed, more than the 30 s of WS-NFR001 (event_id 5f0c3a52-...)
```

The time is counted from the `occurred_at` of the event, so it includes how long the warehouse took to publish it (at most 5 seconds, WH-NFR001).

| Situation | Time until `GET /products` shows the new stock | Within 30 s? |
| --- | --- | --- |
| Normal | The warehouse's publishing time plus a few milliseconds: RabbitMQ delivers right away, and saving is one update | Yes |
| Saving fails once | Plus 2 seconds, then the message is handled again | Yes |
| Saving fails twice | Not shown: the message is dropped, the next stock change of that SKU corrects it | No |
| Many changes at once | They wait in the queue and are handled one by one, a few milliseconds each | Yes, unless thousands arrive at once |
| RabbitMQ was down | The webshop retries with a backoff of 1, 2, 4 ... up to 30 seconds, then handles the waiting changes | Not guaranteed: up to about 30 s after RabbitMQ is back |
| The webshop was down | The queue is durable, so the changes are applied when the webshop starts again | No, the time it was down is added |

So the 30 seconds hold while the webshop is connected to RabbitMQ. Right after RabbitMQ was down, the stock can be up to about 30 seconds plus processing behind; the backoff stays at 30 seconds so a webshop does not keep hammering a RabbitMQ that is down.

**Test it with a real RabbitMQ.** `tests/integration/stockWithin30Seconds.test.ts` publishes a `stock.level_changed` and checks that `GET /products/{sku}` shows it within 30 seconds. It uses its own temporary exchange and queue, so a webshop running on the same RabbitMQ is not affected. CI has no RabbitMQ, so it only runs when `RABBITMQ_TEST_URL` is set, for example with the RabbitMQ of Docker Compose (`docker compose up -d rabbitmq` in `code/backend`):

```powershell
$env:RABBITMQ_TEST_URL = "amqp://guest:guest@127.0.0.1:5672"
npm test -- tests/integration
```

---

## API

Through the gateway, with the prefix `/api/webshop`. Lists have `page` (default 1) and `page_size` (default 25) and return `{ data, page, page_size, total }`. Errors have the format `{ "error": { "code", "message" } }`: `404 NOT_FOUND` for an unknown SKU and `400 VALIDATION_FAILED` for an invalid `page`.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/products` | The catalogue: the 24 SKUs of the six products |
| GET | `/products/{sku}` | One product |
| POST | `/orders` | Proof of concept: publishes the order to RabbitMQ (`202`) |

```json
{
  "sku": "MUG-WHT-330ML-001",
  "name": "Photo mug",
  "description": "A ceramic mug with your own photo or text, dishwasher safe.",
  "unit_price": 14.95,
  "stock_level": 180,
  "in_stock": true,
  "expected_delivery_days": 6
}
```

**Try it yourself.** The warehouse does not publish `stock.level_changed` on `gifts4u.events` yet (its stock changes follow in the Warehouse epic), so publish one by hand. Start the webshop and RabbitMQ (`docker compose up --build webshop-service api-gateway-service` in `code/backend`), then:

```bash
curl http://localhost:3000/api/webshop/products   # the 24 SKUs
docker compose exec rabbitmq rabbitmqadmin publish exchange=gifts4u.events routing_key=stock.level_changed \
  payload='{"event_id":"5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11","event_type":"stock.level_changed","event_version":1,"occurred_at":"2026-12-07T14:00:00Z","producer":"WAREHOUSE","correlation_id":"a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21","data":{"sku":"MUG-WHT-330ML-001","product_name":"Mug","quantity_on_hand":200,"quantity_reserved":20,"quantity_available":180,"reorder_point":100,"physical_store_stock":30,"quantity_delta":-5}}'
docker compose logs webshop-service
```

The log shows `Stock of MUG-WHT-330ML-001 saved: 180 available, ... s after it changed`. Publish a message for a SKU that is not in the catalogue to see it ignored. You can also publish from the RabbitMQ management UI (<http://localhost:15672>, `guest` / `guest`): **Exchanges > gifts4u.events > Publish message**, routing key `stock.level_changed`.

---
