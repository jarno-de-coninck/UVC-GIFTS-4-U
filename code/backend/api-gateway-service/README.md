# api-gateway-service

A single entry point that proxies incoming HTTP traffic to the backend services in this repo. It does not hold any data or state of its own — it's a thin routing layer built on Express and [http-proxy-middleware](https://github.com/chimurai/http-proxy-middleware).

> The service is self-contained: it only needs the URLs of the services it proxies to.

## Quick Start

### Prerequisites

- Node.js 24 (current LTS)
- npm
- The services you want to reach through the gateway, running locally (see [Routing](#routing))

### Installation

```bash
# Create your local environment file
cp .env.example .env

npm install
npm run dev
```

The gateway will be available at <http://localhost:3000>.

### Build for Production

```bash
npm run build
npm start
```

### Docker

The `Dockerfile` is a multi-stage build on `node:24-bookworm-slim`; the final image only contains the compiled `dist/` and production `node_modules`. `.env` is excluded from the image (see `.dockerignore`), so pass it in at runtime:

```bash
docker build -t api-gateway-service .
docker run -p 3000:3000 --env-file .env api-gateway-service
```

Inside a container, `localhost` refers to the container itself, not your machine. If a service runs on your host, override its upstream URL with `host.docker.internal`, for example:

```bash
docker run -p 3000:3000 --env-file .env \
  -e HK_EXPORT_SERVICE_URL=http://host.docker.internal:4006 \
  api-gateway-service
```

To run the gateway together with the services, use the `docker-compose.yml` in `code/backend` instead.

---

## Project Structure

```text
src/
├── server.ts               # Loads .env, starts the app and logs the routes
├── app.ts                  # Express app: the proxies, /health, the 404 handler and the error handler
├── middleware/
│   └── errorHandling.ts    # asyncHandler wrapper + central error handler (500 INTERNAL_ERROR)
├── routes/
│   ├── warehouse.ts        # /api/warehouse → warehouse-service
│   ├── controlTower.ts     # /api/control-tower → control-tower-service
│   ├── webshop.ts          # /api/webshop → webshop-service
│   ├── hkExport.ts         # /api/hk-export → hk-export-service
│   ├── dhl.ts              # /api/dhl → dhl-service
│   └── printz.ts           # /api/printz → printz-service
└── validation/
    └── schemas.ts          # Placeholder for gateway-level request validation

tests/
├── app.test.ts             # /health, the 404 and the 502 when an upstream is down
├── middleware/
│   └── errorHandling.test.ts  # The 500 format, and that the real error is only logged
└── tsconfig.json           # TypeScript config for the tests

jest.config.js              # Jest config (ESM + ts-jest)
tsconfig.json               # TypeScript config (ESM, NodeNext, src/ → dist/)
.env.example                # Template for your local .env
.gitignore / .dockerignore  # Keep .env, node_modules and dist out of git and the image
Dockerfile                  # Multi-stage Debian-slim build for the production image
test-api.js                 # Smoke test through the gateway (npm run test:api)
```

This service uses native ESM, so relative imports end in `.js` (TypeScript resolves `./routes/dhl.js` to `dhl.ts`).

---

## Routing

Every proxy removes its own prefix before it forwards the request, so `/api/dhl/health` becomes `/health` on `dhl-service`.

| Path | Proxied to | Env var | Auth required |
| --- | --- | --- | --- |
| `/api/warehouse` | `warehouse-service` | `WAREHOUSE_SERVICE_URL` | No |
| `/api/control-tower` | `control-tower-service` | `CONTROL_TOWER_SERVICE_URL` | No |
| `/api/webshop` | `webshop-service` | `WEBSHOP_SERVICE_URL` | No |
| `/api/hk-export` | `hk-export-service` | `HK_EXPORT_SERVICE_URL` | No |
| `/api/dhl` | `dhl-service` | `DHL_SERVICE_URL` | No |
| `/api/printz` | `printz-service` | `PRINTZ_SERVICE_URL` | No |
| `/health` | handled locally, reports gateway status and configured upstreams | | No |

This is a pass-through proxy — it doesn't re-implement each route, it just forwards matching paths (any method) to the upstream service and streams back its response, including error responses. Each upstream service is the source of truth for its own request validation and business logic.

Because `express.json()` runs before the proxy (so `/health` and other local routes can read a JSON body), request bodies are already parsed by the time they reach the proxy. The proxy re-serializes them via `http-proxy-middleware`'s `fixRequestBody` (wired into `on.proxyReq`) — without it, write requests forwarded through the gateway would hang waiting for a body that was already consumed. Every route file in `src/routes/` needs this.

See `src/routes/` for the proxy definitions and `src/app.ts` for how they're mounted.

---

## Errors

Errors the gateway creates itself use the error format of [`products/api-specification.md`](../../../products/api-specification.md) (*General*), so a frontend can always read `error.code` and `error.message`:

```json
{ "error": { "code": "NOT_FOUND", "message": "No route for GET /does-not-exist" } }
```

| Status | Code | When |
| --- | --- | --- |
| 404 | `NOT_FOUND` | No route matches the path |
| 500 | `INTERNAL_ERROR` | Unexpected error in the gateway. The real error is only logged, never sent to the client |
| 502 | `UNAVAILABLE` | The service behind the path cannot be reached, for example `hk-export-service is unavailable` |

Errors from an upstream service (such as its `400` or `409`) are passed through unchanged.

### Try it yourself

With the gateway running on port 3000 (for example via `docker compose up --build api-gateway-service` in `code/backend`):

```bash
# 404 NOT_FOUND
curl -i http://127.0.0.1:3000/does-not-exist

# 502 UNAVAILABLE when hk-export-service is not running
curl -i http://127.0.0.1:3000/api/hk-export/restock-orders
```

---

## Environment Variables

Configuration is read from a `.env` file in the service folder, loaded via `import 'dotenv/config'` as the very first import in `src/server.ts` — the route modules read the upstream URLs when they are imported, so `.env` must be loaded before them. `.env` is git-ignored, so each developer keeps their own copy. Create it from the committed template:

```bash
cp .env.example .env
```

`.env.example` contains:

```env
# Server
PORT=3000
NODE_ENV=development

# Downstream services
WAREHOUSE_SERVICE_URL=http://localhost:4003
CONTROL_TOWER_SERVICE_URL=http://localhost:4007
WEBSHOP_SERVICE_URL=http://localhost:4002
HK_EXPORT_SERVICE_URL=http://localhost:4006
DHL_SERVICE_URL=http://localhost:4005
PRINTZ_SERVICE_URL=http://localhost:4004
```

| Variable | Description | Default if unset |
| --- | --- | --- |
| `PORT` | Port the gateway listens on | `3000` |
| `NODE_ENV` | Runtime environment | `development` |
| `WAREHOUSE_SERVICE_URL` | Base URL of `warehouse-service` | `http://localhost:4003` |
| `CONTROL_TOWER_SERVICE_URL` | Base URL of `control-tower-service` | `http://localhost:4007` |
| `WEBSHOP_SERVICE_URL` | Base URL of `webshop-service` | `http://localhost:4002` |
| `HK_EXPORT_SERVICE_URL` | Base URL of `hk-export-service` | `http://localhost:4006` |
| `DHL_SERVICE_URL` | Base URL of `dhl-service` | `http://localhost:4005` |
| `PRINTZ_SERVICE_URL` | Base URL of `printz-service` | `http://localhost:4004` |

When you add a new variable, add it to `.env.example` too (with a safe placeholder value, never a real secret) so others know it exists.

---

## Dependencies

### Production

- **express** — web framework
- **http-proxy-middleware** — request proxying
- **cors** — CORS middleware
- **dotenv** — loads `.env`

### Development

- **typescript** — TypeScript compiler
- **tsx** — TypeScript/ESM runner with watch mode, used for `npm run dev`
- **jest**, **ts-jest**: test runner, with TypeScript and ESM support
- **supertest**: sends requests to the Express app in tests without opening a port

This service uses native ESM (`"type": "module"` + `moduleResolution: NodeNext`), like every service in `code/backend`.

---

## Available Scripts

```bash
npm run dev           # Start dev server with hot reload (tsx watch)
npm run build         # Compile TypeScript
npm start             # Run compiled build
npm run type-check    # TypeScript check of src/ and tests/ without building
npm run lint          # ESLint
npm test              # Jest tests in tests/ (no services needed)
npm run test:api      # Smoke-test the gateway (dhl-service must be running)
```

---

## License

MIT
