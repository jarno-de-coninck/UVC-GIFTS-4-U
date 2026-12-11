# webshop-service

The service behind the GIFTS-4-U webshop. It serves the catalogue of the six products (WS-FR001) from its own database. `POST /orders` is still the proof of concept from the starter: it publishes the order to the `orders` exchange in RabbitMQ. See the Webshop section of [products/api-specification.md](../../../products/api-specification.md) for the endpoints.

## Quick Start

### Prerequisites

- Node.js 24 (current LTS)
- npm
- RabbitMQ, for example `docker compose up rabbitmq` in `code/backend`. The service publishes orders to it and does not start without it

### Installation

```bash
# Create your local environment file
cp .env.example .env

npm install            # also generates the Prisma client
npm run prisma:migrate # creates data/database.sqlite with the table and the six products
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
├── server.ts               # Loads .env, connects to RabbitMQ (orders) and starts the HTTP server
├── generated/prisma/       # Generated Prisma client (git-ignored, created by npm install)
├── lib/
│   ├── RabbitMQPublisher.ts    # Publisher for the order proof of concept (orders exchange)
│   ├── rabbitmq.ts             # The shared order publisher
│   ├── prisma.ts               # The shared Prisma client for the webshop database
│   ├── pagination.ts           # page and page_size from the query string
│   └── errors.ts               # NotFoundError and ValidationError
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
└── migrations/             # SQL migrations, applied with prisma migrate. One of them inserts the six products
tests/
├── app.test.ts             # Jest + supertest tests for the app
├── helpers/testDatabase.ts # Creates a fresh, migrated SQLite file per test file
├── lib/                    # The migrations and the six products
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

The webshop has its own SQLite database that only this service connects to (WS-TR002). For now it has one table, `product`, the `PRODUCT` entity of the webshop ERD in [products/erd.md](../../../products/erd.md):

| Column | Meaning |
| --- | --- |
| `sku` | Primary key, the same SKUs as the warehouse inventory (`TSH-001`, `MUG-001`, `PHC-001`, `CSH-001`, `DUV-001`, `STF-001`) |
| `name`, `description`, `unit_price` | The catalogue data the webshop owns |

The catalogue is fixed at six products (WS-FR001), so the products are inserted by a migration, like the partners of the Control Tower. Every database has them from the start, in tests too.

---

## API

On port 4002. The API gateway route `/api/webshop` follows with US-WS-04. Lists have `page` (default 1) and `page_size` (default 25) and return `{ data, page, page_size, total }`. Errors have the format `{ "error": { "code", "message" } }`: `404 NOT_FOUND` for an unknown SKU and `400 VALIDATION_FAILED` for an invalid `page`.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/products` | The catalogue of the six products |
| GET | `/products/{sku}` | One product |
| POST | `/orders` | Proof of concept: publishes the order to RabbitMQ (`202`) |

```json
{
  "sku": "MUG-001",
  "name": "Photo mug",
  "description": "A ceramic mug with your own photo or text, dishwasher safe.",
  "unit_price": 14.95
}
```

---
