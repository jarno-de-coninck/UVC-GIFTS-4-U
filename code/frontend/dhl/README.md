# dhl

The DHL frontend for GIFTS-4-U (DHL-TR001). It is a SvelteKit (Svelte 5, TypeScript) single-page app, styled with Tailwind CSS v4, with the same setup as the other frontends. It is kept simple on purpose: it is an internal tool to follow and move shipments. It only talks to `dhl-service` through the API gateway (`/api/dhl`).

The Shipments page shows the newest 100 shipments from `GET /shipments`: tracking number, leg, the order, restock order or return it belongs to, status, van estimate and expected delivery date (US-DHL-05 AC1).

The table updates itself (US-DHL-05 AC2): the page listens to `GET /shipments/stream` and reloads the list every time a shipment was saved or changed. When a reload fails, the table keeps the last list. The status buttons and the scenario buttons are added in later issues.

## Quick Start

Needs Node.js 24.15 or newer (required by `jsdom`; `.npmrc` sets `engine-strict`, so `npm install` refuses older versions).

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Configuration

The API base URL comes from `VITE_DHL_API_URL`. Leave it unset to use the gateway path `/api/dhl`. To set it, copy the template and fill it in:

```bash
cp .env.example .env
```

| Variable | Description | Default if unset |
| --- | --- | --- |
| `VITE_DHL_API_URL` | Base URL of the DHL API | `/api/dhl` |

The dev server has no API of its own. To use real data, start `dhl-service` and the API gateway, and point the frontend to the gateway:

```bash
# in code/backend
docker compose up --build -d dhl-service
docker compose up --build -d --no-deps api-gateway-service

# in code/frontend/dhl, with VITE_DHL_API_URL="http://localhost:3000/api/dhl" in .env
npm run dev
```

## Structure (Atomic Design)

```text
src/
├── app.html, app.css       # HTML shell, Tailwind and the DHL colours
├── lib/
│   ├── api/dhlApi.ts       # Calls to the DHL API and the live stream
│   ├── status.ts           # Readable labels for the status, leg and reference type
│   ├── format.ts           # Date formatting
│   ├── types.ts            # The Shipment type of the API
│   └── components/         # atoms, molecules and organisms
└── routes/                 # The Shipments page and the layout around it
tests/                      # Vitest tests, mirroring src/
```

## Scripts

```bash
npm run dev      # Start with hot reload on http://localhost:5173
npm run build    # Build the static app into build/
npm test         # Run the Vitest tests in tests/
npm run lint     # Run ESLint
npm run check    # Run svelte-check: types and Svelte warnings
```

CI runs lint, check, the tests and the build for every pull request (job `dhl-frontend`).
