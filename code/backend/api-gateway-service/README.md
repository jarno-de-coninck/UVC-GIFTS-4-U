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
├── server.ts               # Loads .env, mounts the proxies, /health and the 404 handler
├── middleware/
│   └── errorHandling.ts    # asyncHandler wrapper + central error handler
├── routes/
│   ├── hkExport.ts         # /api/hk-export → hk-export-service
│   └── dhl.ts              # /api/dhl → dhl-service
└── validation/
    └── schemas.ts          # Placeholder for gateway-level request validation

tsconfig.json               # TypeScript config (ESM, NodeNext, src/ → dist/)
.env.example                # Template for your local .env
.gitignore / .dockerignore  # Keep .env, node_modules and dist out of git and the image
Dockerfile                  # Multi-stage Debian-slim build for the production image
test-api.js                 # Smoke test through the gateway (npm run test:api)
```

This service uses native ESM, so relative imports end in `.js` (TypeScript resolves `./routes/dhl.js` to `dhl.ts`).

---

## Routing

| Path | Proxied to | Auth required |
| --- | --- | --- |
| `/api/hk-export` | `hk-export-service` (`HK_EXPORT_SERVICE_URL`), without the `/api/hk-export` prefix | No |
| `/api/dhl` | `dhl-service` (`DHL_SERVICE_URL`), without the `/api/dhl` prefix, so `/api/dhl/health` becomes `/health` | No |
| `/health` | handled locally, reports gateway status and configured upstreams | No |

Requests to any other path receive a `404`.

This is a pass-through proxy — it doesn't re-implement each route, it just forwards matching paths (any method) to the upstream service and streams back its response, including error responses. Each upstream service is the source of truth for its own request validation and business logic.

Because `express.json()` runs before the proxy (so `/health` and other local routes can read a JSON body), request bodies are already parsed by the time they reach the proxy. The proxy re-serializes them via `http-proxy-middleware`'s `fixRequestBody` (wired into `on.proxyReq`) — without it, write requests forwarded through the gateway would hang waiting for a body that was already consumed. Every route file in `src/routes/` needs this.

See `src/routes/` for the proxy definitions and `src/server.ts` for how they're mounted.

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
```

| Variable | Description | Default if unset |
| --- | --- | --- |
| `PORT` | Port the gateway listens on | `3000` |
| `NODE_ENV` | Runtime environment | `development` |
| `HK_EXPORT_SERVICE_URL` | Base URL of `hk-export-service` | `http://localhost:4006` |
| `DHL_SERVICE_URL` | Base URL of `dhl-service` | `http://localhost:4005` |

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

This service uses native ESM (`"type": "module"` + `moduleResolution: NodeNext`), like every service in `code/backend`.

---

## Available Scripts

```bash
npm run dev           # Start dev server with hot reload (tsx watch)
npm run build         # Compile TypeScript
npm start             # Run compiled build
npm run type-check    # TypeScript check without building
npm run test:api      # Smoke-test the gateway (dhl-service must be running)
```

---

## License

MIT
