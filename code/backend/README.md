# GIFTS-4-U backend

The backend of the GIFTS-4-U supply chain platform: one microservice per partner, connected through RabbitMQ. The target architecture is described in [products/component-diagram.md](../../products/component-diagram.md) and the endpoints and messages in [products/api-specification.md](../../products/api-specification.md).

## Services

| Service | Port | Status | Description |
| --- | --- | --- | --- |
| [api-gateway-service](api-gateway-service/) | 3000 | From the starter | Single entry point. Proxies `/cars` to `car-service`, `/auth` to `auth-service` and `/api/webshop` to `webshop-service`. See [api-gateway-service/README.md](api-gateway-service/README.md) |
| [api-gateway-service](api-gateway-service/) | 3000 | From the starter | Single entry point. Proxies `/cars` to `car-service`, `/auth` to `auth-service` and `/api/control-tower` to `control-tower-service`. See [api-gateway-service/README.md](api-gateway-service/README.md) |
| [car-service](car-service/) | 4000 | From the starter | Example Express + Prisma/SQLite API with `GET /cars`. See [car-service/README.md](car-service/README.md) |
| [auth-service](auth-service/) | 4001 | From the starter | JWT auth API: register, login and me. See [auth-service/README.md](auth-service/README.md) |
| [webshop-service](webshop-service/) | 4002 | Proof of concept | `POST /orders` publishes the order to the `orders` exchange in RabbitMQ; `GET /products` and `GET /products/{sku}` return the catalogue with stock status and expected delivery time (in-memory catalogue, reachable through the gateway as `/api/webshop/products`) |
| [warehouse-service](warehouse-service/) | 4003 | Proof of concept | Consumes orders from the `orders` exchange (queue `warehouse.orders`) |
| [control-tower-service](control-tower-service/) | 4007 | In progress | Saves orders from the `orders` exchange (queue `control-tower.orders`) |
| [printz-service](printz-service/) | | Not started | Print jobs at PRINTZ |
| [dhl-service](dhl-service/) | | Not started | Shipments and deliveries by DHL |
| [hk-export-service](hk-export-service/) | 4006 | In progress | Restock orders at Hong Kong Novelty Goods |

The services that are not started yet only contain an `eslint.config.js`. CI skips a service until it has a `package.json`.

Every service follows the same setup and is self-contained, so it can be taken out of this repo on its own:

- Node.js 24, TypeScript, native ESM (`"type": "module"`, `moduleResolution: NodeNext`), `tsx` for hot reload
- Its own `package.json` + `package-lock.json`, `tsconfig.json`, `.env.example`, `eslint.config.js`, `.gitignore`, `.dockerignore` and `Dockerfile`
- The same npm scripts: `dev`, `build`, `start`, `type-check` and `lint`, plus `test` (Jest) or `test:api`, and `prisma:*` for services with a database. `car-service` is the exception: it has no linting and is not part of CI
- Services with a database generate their Prisma client into `src/generated/prisma` on `npm install` and keep their SQLite file in `data/`

## Getting started

### With Docker Compose

```bash
docker compose up --build
```

This starts RabbitMQ, all services in [docker-compose.yml](docker-compose.yml) and the Control Tower frontend.

| URL | What |
| --- | --- |
| `http://localhost:3000` | API gateway, try `GET /cars` or `POST /auth/register` |
| `http://localhost:3000/api/webshop/products` | Product catalogue through the gateway |
| `http://localhost:4002` | Webshop service, try `POST /orders` or `GET /products` |
| `http://localhost:3000/api/control-tower/health` | Control Tower service, through the gateway |
| `http://localhost:8080` | Control Tower frontend |
| `http://localhost:4002` | Webshop service, try `POST /orders` |
| `http://localhost:15672` | RabbitMQ management UI (`guest` / `guest`) |

Every service also has a `GET /health` endpoint.

Databases live in named Docker volumes; `docker compose down -v` removes them. On every start (`SEED_DATABASE` in `docker-compose.yml`), `car-service` is reset to the sample cars and `auth-service` creates the demo users below. `control-tower-service` creates its tables with `prisma migrate deploy` on every start, so an empty volume works too.

To see a message travel from the webshop to the warehouse:

```bash
curl -X POST http://localhost:4002/orders -H 'Content-Type: application/json' \
  -d '{"product":"Printed mug","quantity":2}'
docker compose logs warehouse-service
```

The warehouse logs `Received order:` followed by the order.

### Locally with npm

Docker is the recommended way. To run a single service on its own, use its own terminal:

```bash
cd webshop-service
cp .env.example .env
npm install            # for Prisma services this also generates the client
npm run dev
```

Services with a database (`car-service`, `auth-service`) also need `npm run prisma:migrate` and `npm run prisma:seed` before `npm run dev`. The webshop and warehouse services need a running RabbitMQ, for example `docker compose up rabbitmq`.

### Demo users

The auth-service seed creates two accounts for local development (see [auth-service/README.md](auth-service/README.md#demo-users)):

| Email | Password | Role |
| --- | --- | --- |
| `student@example.com` | `supersecret1` | `USER` |
| `admin@example.com` | `supersecret1` | `ADMIN` |

```bash
curl -X POST http://localhost:3000/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"student@example.com","password":"supersecret1"}'
```

Any other email has to be registered first with `POST /auth/register`.

## Testing

Run the tests inside the service folder (after `npm install`):

| Service | Command | What it does |
| --- | --- | --- |
| `webshop-service`, `warehouse-service` | `npm test` | Jest unit tests in `tests/`, no RabbitMQ needed |
| `car-service`, `auth-service`, `api-gateway-service` | `npm run test:api` | Calls the running API. In `api-gateway-service` this checks the whole stack end to end |

## Linting

Each service has its own `eslint.config.js`. Run ESLint inside the service folder (after `npm install`):

```bash
cd warehouse-service
npm run lint              # report problems
npx eslint . --fix        # also fix what can be fixed automatically
```

CI runs `npm run lint` on pushes to `develop` and on pull requests. Services without a `lint` script are skipped. When you start a new service, copy `eslint.config.js` from another service, add the dev dependencies (`npm install -D eslint @eslint/js typescript-eslint`), and add `"lint": "eslint ."` to the `package.json` scripts.
