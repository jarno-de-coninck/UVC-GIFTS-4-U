# warehouse

The Warehouse frontend for GIFTS-4-U. It is a SvelteKit (Svelte 5, TypeScript) single-page app that follows the prototype style and only talks to `warehouse-service` through the API gateway (`/api/warehouse`).

## Quick Start

Needs Node.js 24.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Structure (Atomic Design)

- `src/lib/components/atoms/` - basic UI building blocks (e.g. `StatusBadge`)
- `src/lib/components/molecules/` - small combinations of atoms (e.g. `PageHeader`, `StockRow`)
- `src/lib/components/organisms/` - full page sections (e.g. `AppHeader`, `StockTable`)
- `src/lib/api/` - `warehouseApi.ts` client for warehouse API requests
- `src/routes/` - SvelteKit pages (`+page.svelte` shows the Stock page)

## Scripts

```bash
npm run dev      # Start with hot reload on http://localhost:5173
npm run build    # Build the static app into build/
npm run preview  # Serve the build locally
npm test         # Run the Vitest tests in tests/
npm run lint     # Run ESLint
npm run check    # Run svelte-check: types and Svelte warnings
```
