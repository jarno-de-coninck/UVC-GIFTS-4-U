# GIFTS-4-U Webshop frontend

The standalone SvelteKit frontend for the webshop. This first slice implements **US-WS-01: Browse the six products in the catalogue**.

The catalogue loads the six products from the API gateway (`GET /api/webshop/products`). Every product card shows its stock status, and the product details page (`/products/<sku>`) shows the stock status and the expected delivery time: 6 days when in stock, longer when out of stock (WS-FR009). It does not implement product personalisation or ordering.

The gateway URL is set with `VITE_API_URL` (default `http://localhost:3000`, see `.env.example`). Start the backend first: `cd ../../backend && docker compose up --build`.

## Run locally

Requires Node.js 24.

```bash
npm install
npm run dev
```

Open http://localhost:5173.

## Checks

```bash
npm run check
npm run build
```
