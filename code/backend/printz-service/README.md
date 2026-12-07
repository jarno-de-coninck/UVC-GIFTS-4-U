# printz-service

The service for PRINTZ Middelburg, the print company that personalises the products. It will receive print orders from the warehouse, print B2B orders first, report every print step and request DHL transport to the customer when a product is ready. See the PRINTZ section of [products/api-specification.md](../../../products/api-specification.md) for the planned endpoints and events.

> For now the service only has a health endpoint. RabbitMQ, the database and Docker are added in later issues.

## Quick Start

### Prerequisites

- Node.js 24 (current LTS)
- npm

### Installation

```bash
# Create your local environment file
cp .env.example .env

npm install
npm run dev
```

The service will be available at <http://localhost:4004>. Check it with `GET /health`.

### Build for Production

```bash
npm run build
npm start
```

---

## Project Structure

```text
src/
├── app.ts                  # Express app with /health, kept separate so tests can import it
└── server.ts               # Loads .env and starts the HTTP server
tests/
└── app.test.ts             # Jest + supertest tests for the app

tsconfig.json               # TypeScript config (ESM, NodeNext, src/ → dist/)
jest.config.js              # Jest config for ESM + TypeScript
eslint.config.js            # ESLint config, identical in every service
.env.example                # Template for your local .env
```

This service uses native ESM, so relative imports end in `.js` (TypeScript resolves `./app.js` to `app.ts`).

---

## Communication with other services

PRINTZ only talks to other services through its own API and RabbitMQ. It has no HTTP client and never calls another service directly (US-PZ-16). This keeps PRINTZ independent: it starts and keeps working when the webshop, warehouse, DHL or HK is down.

---

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Returns `200` with `{ "status": "ok", "service": "printz-service", "environment": "development" }` |

---

## Environment Variables

Configuration is read from a `.env` file in the service folder, loaded via `import 'dotenv/config'` as the very first import in `src/server.ts`. `.env` is git-ignored, so each developer keeps their own copy. Create it from the committed template:

```bash
cp .env.example .env
```

| Variable | Description | Default if unset |
| --- | --- | --- |
| `PORT` | Port the service listens on | `4004` |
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
```

---

## License

MIT
