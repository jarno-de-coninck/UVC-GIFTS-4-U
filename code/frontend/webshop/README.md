# GIFTS-4-U Webshop frontend

The standalone SvelteKit frontend for the webshop. This slice implements **US-WS-01: Browse the six products in the catalogue** and **US-WS-02: See stock level and expected delivery time per product**.

The catalogue loads the six products from the API gateway (`GET /api/webshop/products`). Every product card shows its stock status, and the product details page (`/products/<sku>`) shows the stock status and the expected delivery time: 6 days when in stock, longer when out of stock (WS-FR009). It does not implement product personalisation or ordering.

The gateway URL is set with `VITE_API_URL` (default `http://localhost:3000`, see `.env.example`). Start the backend first: `cd ../../backend && docker compose up --build`.

## Run locally

Requires Node.js 24.

```bash
npm install
npm run dev
```

Open http://localhost:5173.

## Scripts

```bash
npm run dev      # Start with hot reload on http://localhost:5173
npm run build    # Build the static app into build/
npm run preview  # Serve the build locally
npm test         # Run the Vitest tests in tests/
npm run lint     # Run ESLint
npm run check    # Run svelte-check: types and Svelte warnings of every component
```

CI (`.github/workflows/ci.yml`, job `webshop-frontend`) runs lint, check, test and build on every pull request, the same as for the Control Tower frontend.

## Tests

The Vitest tests in `tests/` mock the API client, so they need neither the gateway nor the backend:

- `tests/lib/`: the API client (URLs, 404 and error handling) and the product helpers
- `tests/components/`: `StockStatus` (in stock, out of stock, delivery time)
- `tests/routes/`: the catalogue page and the product details page (loading, error, empty and search states)

## API

The webshop calls `GET /api/webshop/products` and `GET /api/webshop/products/<sku>` on the API gateway. The gateway forwards them to the `webshop-service` as `/products` and `/products/<sku>`. A product has `sku`, `name`, `description`, `unit_price`, `stock_level`, `in_stock` and `expected_delivery_days` (see [products/api-specification.md](../../../products/api-specification.md)).
