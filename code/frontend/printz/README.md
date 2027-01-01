# printz

The PRINTZ frontend for GIFTS-4-U, for the PRINTZ employees who print the personalised products. It is a SvelteKit (Svelte 5, TypeScript) single-page app (PZ-TR001, US-PZ-07), styled with Tailwind CSS v4 like the HK Export and Control Tower frontends. It only talks to `printz-service` through the API gateway (`/api/printz`).

The app has one page, "Print queue" (US-PZ-08). It shows every print job in a table in queue order, B2B orders first with a "B2B" label, and the table updates by itself when a job changes.

## Print queue

- The page loads `GET /print-jobs?page_size=100` (`fetchPrintQueue()`): the whole queue of a test run on one page, in the order of the API.
- Columns: order (order number with the `order_id` below it), SKU and quantity (one line per product), priority (`B2B` or `B2C`), status and expected ready date.
- Live updates (US-PZ-08 AC3): `subscribeToPrintJobs()` listens to `GET /print-jobs/stream` (Server-Sent Events). After every message the page loads the queue again. When a reload fails, the last queue stays on screen; when several loads overlap, only the newest one is shown.
- The page shows an empty state when there are no jobs and an error message when the first load fails.

## Quick Start

Needs Node.js 24.15 or newer (required by `jsdom`; `.npmrc` sets `engine-strict`, so `npm install` refuses older versions).

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Configuration

The API base URL comes from `VITE_PRINTZ_API_URL`. Leave it unset to use the gateway path `/api/printz`. To set it, copy the template and fill it in:

```bash
cp .env.example .env
```

| Variable | Description | Default if unset |
| --- | --- | --- |
| `VITE_PRINTZ_API_URL` | Base URL of the PRINTZ API | `/api/printz` |

Every API call goes through `getPrintzApiBase()` in `src/lib/api/printzApi.ts`, so the frontend only calls the PRINTZ API (US-PZ-07 AC3).

## Structure (Atomic Design)

```text
src/
├── app.html                # HTML shell with the fonts
├── app.css                 # Tailwind import, the prototype colours and fonts (@theme) and base styles
├── lib/
│   ├── api/printzApi.ts    # Base URL, fetchPrintQueue() and subscribeToPrintJobs()
│   ├── assets/favicon.svg
│   ├── components/
│   │   ├── atoms/PriorityBadge.svelte        # "B2B" label, or plain "B2C"
│   │   ├── atoms/StatusBadge.svelte          # Print job status as a readable label
│   │   ├── molecules/PageHeader.svelte       # Page title with an optional subtitle
│   │   ├── organisms/AppHeader.svelte        # GIFTS-4-U PRINTZ logo and the navigation
│   │   └── organisms/PrintQueueTable.svelte  # The print queue table
│   ├── format.ts           # formatDate(): "16 Dec 2026", in Europe/Amsterdam
│   ├── index.ts            # Exports of src/lib, imported as #lib
│   ├── status.ts           # Label per print job status
│   └── types.ts            # The PrintJob resource of the API
└── routes/
    ├── +layout.svelte      # AppHeader around every page
    ├── +layout.ts          # Browser only, no server-side rendering
    └── +page.svelte        # The Print queue page: loading, empty, error and the live table
tests/
├── components/
│   ├── atoms/PriorityBadge.test.ts           # B2B and B2C label
│   ├── atoms/StatusBadge.test.ts             # Label of every status
│   ├── molecules/PageHeader.test.ts          # Title as heading, optional subtitle
│   ├── organisms/AppHeader.test.ts           # Brand and the current page in the navigation
│   └── organisms/PrintQueueTable.test.ts     # Columns, values, queue order, B2B, several products
├── helpers/testData.ts     # printJob(): a PrintJob as the API returns it
├── lib/printzApi.test.ts   # Base URL, loading the queue and the live stream
└── routes/page.test.ts     # Table, empty state, error, live updates and overlapping loads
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

CI runs lint, check, the tests and the build for every pull request (job `printz-frontend`).
