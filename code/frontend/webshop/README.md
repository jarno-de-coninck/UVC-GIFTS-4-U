# webshop

The webshop frontend for GIFTS-4-U, where customers browse the six products. It is a SvelteKit (Svelte 5, TypeScript) single-page app that follows the prototype style, styled with Tailwind CSS v4 like the other frontends. It only talks to `webshop-service` through the API gateway (`/api/webshop`).

For now it has the product overview and a page per product, with a category filter. The page of a product shows "In stock" and the delivery time of 6 days, or "Out of stock" and the longer delivery time (US-WS-02 AC1-2). Every card shows "In stock" when any colour or size of the product is in stock, and "Out of stock" when none is (US-WS-02). The cart, checkout and personalisation follow in other epics. The image of a product is a Material icon on a coloured tile until there are product photos.

## Quick Start

Needs Node.js 24.15 or newer (required by `jsdom`; `.npmrc` sets `engine-strict`, so `npm install` refuses older versions) and the API gateway with `webshop-service` running, for example `docker compose up --build api-gateway-service` in `code/backend`.

```bash
npm install
npm run dev
```

Then open http://localhost:5173. In Docker Compose the shop is built into an nginx image and served on http://localhost:8081 (`docker compose up --build webshop-frontend` in `code/backend`).

## Configuration

The API base URL comes from `VITE_WEBSHOP_API_URL`, or from `VITE_API_URL` (the URL of the API gateway, the same variable the Control Tower and Warehouse frontends use, which the `Dockerfile` sets at build time). Leave both unset to use the gateway on `http://localhost:3000/api/webshop`. To set one, copy the template and fill it in:

```bash
cp .env.example .env
```

| Variable | Description | Default if unset |
| --- | --- | --- |
| `VITE_WEBSHOP_API_URL` | Base URL of the webshop API | `${VITE_API_URL}/api/webshop`, or `http://localhost:3000/api/webshop` |
| `VITE_API_URL` | URL of the API gateway | `http://localhost:3000` |

## Pages

| Route | What |
| --- | --- |
| `/` | All gifts: a card per product with its image, name, price and stock status, and a category filter (US-WS-01, US-WS-02). The API has a row per SKU; a product with several colours and sizes gets one card |
| `/products/[sku]` | One gift with its description, "In stock" or "Out of stock" and the delivery time (US-WS-02), and the choice of colour and size. Each choice is its own SKU, so it links to the page of that SKU |
| `/products` | Opens `/`, where all gifts are |
| `/cart` | Your cart. Only the title for now, follows in US-WS-07 |
| `/checkout` | Checkout. Only the title for now, follows in US-WS-07, US-WS-08 and US-WS-10 |
| `/orders` | Order lookup, "Where is my order?". Only the title for now, follows in US-WS-17 |
| `/account` | My account. Only the title for now, follows in US-WS-16 |
| `/login` | Log in. Only the title for now, follows in US-WS-16 |
| `/register` | Create an account. Only the title for now, follows in US-WS-15 |

## Structure (Atomic Design)

```text
src/
├── app.html                # HTML shell with the fonts
├── app.css                 # Tailwind import, the prototype colours and fonts (@theme) and base styles
├── lib/
│   ├── api/webshopApi.ts   # fetchProducts(), fetchProduct() and getWebshopApiBase(): the webshop API through the gateway
│   ├── assets/favicon.svg
│   ├── components/
│   │   ├── atoms/StockBadge.svelte           # "In stock" or "Out of stock"
│   │   ├── molecules/CategoryFilter.svelte   # The buttons to filter the products by category
│   │   ├── molecules/PageHeader.svelte       # Page title with an optional subtitle
│   │   ├── molecules/ProductCard.svelte      # One product in the overview
│   │   ├── molecules/VariantPicker.svelte    # The colours and sizes of one product
│   │   ├── organisms/AppHeader.svelte        # GIFTS 4 U logo and the navigation
│   │   ├── organisms/ProductGrid.svelte      # The cards of all products
│   │   └── organisms/ProductDetail.svelte    # The page content of one product
│   ├── productCategories.ts # The category of each product and the filter on it (US-WS-01 AC2)
│   ├── productVisuals.ts   # The icon and colour tile of each product, until there are product photos
│   ├── sku.ts              # Reads the product, colour and size from a SKU, and groups SKUs per product, and whether any SKU of a product is in stock
│   ├── types/product.ts    # The Product type of the API and the formatting of the price
│   └── index.ts            # Exports of src/lib, imported as #lib
└── routes/
    ├── +layout.svelte      # AppHeader around every page
    ├── +layout.ts          # Browser only, no server-side rendering
    ├── +page.svelte        # The overview of all gifts
    ├── products/+page.ts  # Opens the overview
    ├── products/[sku]/+page.svelte   # One gift
    └── cart, checkout, orders, account, login, register   # A +page.svelte each, only the title for now
tests/
├── fixtures.ts             # Example products and API responses
├── components/             # The components, mirroring src/lib/components
├── lib/                    # The API client and the formatting
└── routes/                 # The pages, with a fake API
```

Style components with Tailwind classes, not `<style>` blocks. The prototype colours and fonts from `@theme` in `app.css` are available as classes such as `bg-page`, `text-ink`, `text-muted`, `bg-yellow` and `font-display`.

New components go in `src/lib/components/atoms/` (basic building blocks), `molecules/` (small combinations) or `organisms/` (full page sections). Their tests mirror that path in `tests/components/`.

## Scripts

```bash
npm run dev      # Start with hot reload on http://localhost:5173
npm run build    # Build the static app into build/
npm run preview  # Serve the build locally
npm test         # Run the Vitest tests in tests/
npm run lint     # Run ESLint
npm run check    # Run svelte-check: types and Svelte warnings
```
