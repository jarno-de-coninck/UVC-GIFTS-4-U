# dhl-service

The service for DHL, the transport company of GIFTS-4-U. It will receive transport requests for every leg (Hong Kong → warehouse, warehouse → PRINTZ, PRINTZ → customer and returns from the customer), register each shipment with a tracking number and a van estimate, and publish every status change as an event. See the DHL section of [products/api-specification.md](../../../products/api-specification.md) for the planned endpoints and events, and the use case [Deliver shipment](../../../products/use-cases/deliver-shipment.md) for the full flow.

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

The service will be available at <http://localhost:4005>. Check it with `GET /health`.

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

DHL only talks to other services through its own API and RabbitMQ. It has no HTTP client and never calls another service directly (US-DHL-17). This keeps DHL independent: it starts and keeps working when the warehouse, PRINTZ, HK Export or the webshop is down.

---

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Returns `200` with `{ "status": "ok", "service": "dhl-service", "environment": "development" }` |

---

## Environment Variables

Configuration is read from a `.env` file in the service folder, loaded via `import 'dotenv/config'` as the very first import in `src/server.ts`. `.env` is git-ignored, so each developer keeps their own copy. Create it from the committed template:

```bash
cp .env.example .env
```

| Variable | Description | Default if unset |
| --- | --- | --- |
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
```

---

## License

MIT
