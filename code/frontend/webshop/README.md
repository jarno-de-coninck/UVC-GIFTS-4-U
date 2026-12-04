# GIFTS-4-U Webshop frontend

The standalone SvelteKit frontend for the webshop. This first slice implements **US-WS-01: Browse the six products in the catalogue**.

The catalogue uses the six SKUs and the product names and prices shown in `products/prototype/high-fidelity-prototype.html`. It intentionally does not display stock or delivery information; those belong to US-WS-02. It also does not implement product personalisation or ordering.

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
