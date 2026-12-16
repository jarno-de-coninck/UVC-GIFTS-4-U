# hk-export

The HK Export frontend for GIFTS-4-U, for Hong Kong Novelty Goods, the supplier that restocks the warehouse. It is a SvelteKit (Svelte 5, TypeScript) single-page app (HK-TR001), styled with Tailwind CSS v4 like the Control Tower frontend. It only talks to `hk-export-service` through the API gateway (`/api/hk-export`).

The "Restock orders" page loads the restock orders from `GET /restock-orders` and shows them in a table with the restock order ID, SKU, quantity, status and expected delivery date, newest first (US-HK-06 AC1). It shows only the first page of 25 orders. Without orders it shows an empty state, and when the API cannot be reached it shows an error message.

The table updates itself (US-HK-06 AC2): the page listens to `GET /restock-orders/stream` and reloads the list every time a restock order was saved, dispatched or delayed, like the Control Tower overview. When several reloads overlap, only the newest one is shown. When a reload fails, the table keeps the last list. The stream is closed when the page is left, and the browser reconnects by itself when the connection drops.

Every `CONFIRMED` or `PARTIALLY_DISPATCHED` order has a Dispatch button (US-HK-06 AC3). A click sends everything that is still open (ordered minus dispatched) with `POST /restock-orders/{restock_order_id}/dispatch`, and the row shows the new status as soon as the API answers. While the request runs, every Dispatch button is disabled, so the same order can't be sent twice, and the clicked one says "Dispatching...". Each button also carries the SKU as text for screen readers only, so they read "Dispatch MUG-WHT-330ML-001" and also hear the "Dispatching..." state. When HK refuses, for example because the order no longer exists (404), was already fully dispatched (409) or more is sent than is open (422), HK's own message is shown above the table: it is written for people. The message disappears as soon as the table reloads, because the table then shows the latest state. Any other error, such as the gateway answering `502` while HK is down, shows a plain message instead of the technical one. A `DISPATCHED` order has no button.

Next to Dispatch, every open order has a Dispatch delay button (US-HK-07). It opens a form above the table with a reason and a new expected delivery date. The date field starts at the current expected delivery date, and its date picker only offers later dates (`min`). A date that is the same or earlier, for example when it is typed, is refused in the form, with a message that names the current date, and nothing is sent (AC3). The form has `novalidate`, so that message is shown instead of the browser's own. Otherwise the form sends the number of days between the two dates as `delay_days` with `POST /restock-orders/{restock_order_id}/scenarios/delay`, and the row shows the new expected delivery date as soon as the API answers (AC1). For now every delay is sent as a `TIME` problem; choosing the category comes with #450. The form counts the days from the date the order has when it is saved, so a live update while the form is open can't make it send the wrong number. When HK refuses, for example because the order was fully dispatched in the meantime (409), the form stays open and shows HK's own message; other errors show a plain message. After saving or Cancel, the focus goes back to the button that opened the form.

## Quick Start

Needs Node.js 24.15 or newer (required by `jsdom`; `.npmrc` sets `engine-strict`, so `npm install` refuses older versions).

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Configuration

The API base URL comes from `VITE_HK_API_URL`. Leave it unset to use the gateway path `/api/hk-export`. To set it, copy the template and fill it in:

```bash
cp .env.example .env
```

| Variable | Description | Default if unset |
| --- | --- | --- |
| `VITE_HK_API_URL` | Base URL of the HK Export API | `/api/hk-export` |

### Try it with real data

The dev server has no API of its own, so with the default `/api/hk-export` the page shows the error message. To see real restock orders, run `hk-export-service` and the API gateway in Docker and point the frontend to the gateway:

```bash
# in code/backend
docker compose up --build -d hk-export-service
docker compose up --build -d --no-deps api-gateway-service

# in code/frontend/hk-export, with VITE_HK_API_URL="http://localhost:3000/api/hk-export" in .env
npm run dev
```

Publish a `restock.ordered` as described in the `hk-export-service` README ("Receiving restock orders") and it appears in the table without reloading the page. Click Dispatch to send it: the status changes to Dispatched and the button disappears. Or click Dispatch delay, enter a reason and a later date, and save: the Expected delivery column shows the new date.

## Structure (Atomic Design)

```text
src/
├── app.html                # HTML shell with the fonts
├── app.css                 # Tailwind import, the prototype colours and fonts (@theme) and base styles
├── lib/
│   ├── api/hkApi.ts        # getHkApiBase(), fetchRestockOrders(), dispatchRestockOrder(), delayRestockOrder() and subscribeToRestockOrders(): calls to the HK Export API
│   ├── assets/favicon.svg
│   ├── components/
│   │   ├── atoms/StatusBadge.svelte      # A restock order status as a readable label
│   │   ├── molecules/
│   │   │   ├── DelayForm.svelte          # The Dispatch delay form: reason and new date, refuses a date that is not later
│   │   │   └── PageHeader.svelte         # Page title with an optional subtitle
│   │   └── organisms/
│   │       ├── AppHeader.svelte          # GIFTS-4-U HK EXPORT logo and the navigation
│   │       └── RestockOrderTable.svelte  # The restock orders table with a Dispatch and a Dispatch delay button per open order
│   ├── errors.ts           # RefusedError: HK refused a request (404, 409 or 422), with a message for people
│   ├── format.ts           # Date formatting with a fixed time zone, the value of a date field and the days between two dates
│   ├── status.ts           # Readable label per restock order status
│   ├── types.ts            # The RestockOrder and DelayRequest types of the API
│   └── index.ts            # Exports of src/lib, imported as #lib
└── routes/
    ├── +layout.svelte      # AppHeader around every page
    ├── +layout.ts          # Browser only, no server-side rendering
    └── +page.svelte        # The Restock orders page: table, empty state or error message, reloaded on every live update, dispatches and delays an order
tests/
├── helpers/testData.ts     # A RestockOrder as the API returns it
├── components/
│   ├── atoms/StatusBadge.test.ts             # The label of every status
│   ├── molecules/DelayForm.test.ts           # Start date, sending delay_days, the refused date and reason, refusals and errors
│   └── organisms/
│       ├── AppHeader.test.ts                 # Brand and the current page in the navigation
│       └── RestockOrderTable.test.ts         # Columns, the values of an order, one row per order, the Dispatch and Dispatch delay buttons per status
├── lib/
│   ├── format.test.ts      # The date, the value of a date field and the days between two dates
│   └── hkApi.test.ts       # Base URL, GET /restock-orders, an error status, the dispatch and delay requests and their refusals, and the live stream
└── routes/page.test.ts     # Heading, the table, the empty state, the error message, live updates, dispatching and the delay form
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

CI runs lint, check, the tests and the build for every pull request (job `hk-export-frontend`).
