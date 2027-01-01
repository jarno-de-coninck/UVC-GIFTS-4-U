# printz

The PRINTZ frontend for GIFTS-4-U, for the PRINTZ employees who print the personalised products. It is a SvelteKit (Svelte 5, TypeScript) single-page app (PZ-TR001, US-PZ-07), styled with Tailwind CSS v4 like the HK Export and Control Tower frontends. It only talks to `printz-service` through the API gateway (`/api/printz`).

The app has one page, "Print queue" (US-PZ-08). It shows every print job in a table in queue order, B2B orders first with a "B2B" label, and the table updates by itself when a job changes. Below the queue it shows the daily print capacity (US-PZ-06).

## Print queue

- The page loads `GET /print-jobs?page_size=100` (`fetchPrintQueue()`): the whole queue of a test run on one page, in the order of the API.
- Columns: order (order number with the `order_id` below it), SKU and quantity (one line per product), priority (`B2B` or `B2C`), status and expected ready date.
- Live updates (US-PZ-08 AC3): `subscribeToPrintJobs()` listens to `GET /print-jobs/stream` (Server-Sent Events). After every message the page loads the queue again. When a reload fails, the last queue stays on screen; when several loads overlap, only the newest one is shown.
- The page shows an empty state when there are no jobs and an error message when the first load fails.

## Actions per print job

The Action column has the buttons that fit the status of a job:

| Status | Buttons | Request |
| --- | --- | --- |
| Queued | Start printing | `POST /print-jobs/{id}/advance` |
| Printing | Mark printed, Print failed | `POST /print-jobs/{id}/advance`, `POST /print-jobs/{id}/scenarios/print-failed` |
| Printed | Ready to ship | `POST /print-jobs/{id}/advance` |
| Failed | Print again | `POST /print-jobs/{id}/print-again` |
| Waiting for blanks, Ready to ship | none | |

- **Print failed** (US-PZ-10 AC1) opens a form with a reason. The reason is picked from the quality reasons in `src/lib/reasons.ts` (US-PZ-11 AC1), so every simulated problem belongs to a category.
- **Print again** (US-PZ-10 AC3) puts the job back in the queue as a new attempt.
- While a request is on its way every action button is disabled. When PRINTZ refuses (404 or 409) the page shows the API's message; when the API cannot be reached it shows a plain message.

## Machine breakdown

The **Machine breakdown** button above the table (US-PZ-09 AC1) opens a form with a reason and the expected repair time in whole hours. The reason is picked from the time reasons in `src/lib/reasons.ts` (US-PZ-11 AC1). It sends `POST /scenarios/machine-breakdown`: every queued and printing job is delayed by the repair time, and the table shows the new expected ready dates.

While the printer is broken down (`GET /machine`), a yellow banner shows the reason and the expected repair time, in place of the Machine breakdown button. No job can start or finish printing until someone clicks **Confirm repair** (US-PZ-09 AC3, `POST /machine/repair`): then printing continues, the jobs keep their new dates and the page says "Repair confirmed at 14:05:32. Printing continues.".

After a breakdown or a failed print the page shows a confirmation with the time it was sent, for example "Machine breakdown sent at 14:05:32. 3 orders are delayed by 24 hours." (US-PZ-12 AC3).

## Daily capacity

Below the queue, the **Daily capacity** section (US-PZ-06) shows every day from today on that has a capacity (`GET /capacity`): how many print jobs are planned on it, how many fit on it and how much room is left. A day without room shows as **Full**.

The form above the table sets how many print jobs fit on a day (AC1, `PUT /capacity/{capacity_date}`): a day and a whole number of 0 or more. With 0 no new job is planned on that day. A lower capacity doesn't move jobs that are already planned. A new print job is planned by `printz-service` on the first day from today that still has room (AC2), so the section loads the days again after every live update of the queue.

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
│   ├── api/printzApi.ts    # Base URL, the print queue, the live stream and the job actions
│   ├── assets/favicon.svg
│   ├── components/
│   │   ├── atoms/PriorityBadge.svelte        # "B2B" label, or plain "B2C"
│   │   ├── atoms/StatusBadge.svelte          # Print job status as a readable label
│   │   ├── molecules/MachineBreakdownForm.svelte  # Machine breakdown with a time reason and a repair time
│   │   ├── molecules/MachineDownBanner.svelte  # The printer is broken down, with the Confirm repair button
│   │   ├── molecules/PageHeader.svelte       # Page title with an optional subtitle
│   │   ├── molecules/PrintFailedForm.svelte  # Print failed with a quality reason
│   │   ├── organisms/AppHeader.svelte        # GIFTS-4-U PRINTZ logo and the navigation
│   │   ├── organisms/DailyCapacityPanel.svelte  # The daily capacity per day and the form to set it
│   │   └── organisms/PrintQueueTable.svelte  # The print queue table
│   ├── errors.ts           # RefusedError: PRINTZ refused a request (404, 409)
│   ├── format.ts           # formatDate() "16 Dec 2026" and formatTime() "14:05:32", in Europe/Amsterdam
│   ├── index.ts            # Exports of src/lib, imported as #lib
│   ├── reasons.ts          # The reasons of a print problem, per category
│   ├── status.ts           # Label per print job status
│   └── types.ts            # The PrintJob resource of the API
└── routes/
    ├── +layout.svelte      # AppHeader around every page
    ├── +layout.ts          # Browser only, no server-side rendering
    └── +page.svelte        # The Print queue page: the live table and the job actions
tests/
├── components/
│   ├── atoms/PriorityBadge.test.ts           # B2B and B2C label
│   ├── atoms/StatusBadge.test.ts             # Label of every status
│   ├── molecules/MachineBreakdownForm.test.ts  # Time reasons only, a whole repair time of at least 1 hour
│   ├── molecules/MachineDownBanner.test.ts   # Reason and repair time in Dutch time, Confirm repair
│   ├── molecules/PageHeader.test.ts          # Title as heading, optional subtitle
│   ├── molecules/PrintFailedForm.test.ts     # Quality reasons only, a reason is required, refusals
│   ├── organisms/AppHeader.test.ts           # Brand and the current page in the navigation
│   ├── organisms/DailyCapacityPanel.test.ts  # Planned, capacity and room per day, Full, the capacity form
│   └── organisms/PrintQueueTable.test.ts     # Columns, values, queue order, B2B, the buttons per status
├── helpers/testData.ts     # printJob(): a PrintJob as the API returns it
├── lib/format.test.ts      # Date and time in the Dutch time zone
├── lib/printzApi.test.ts   # Base URL, loading the queue, the live stream, the job actions, the breakdown and the repair
└── routes/page.test.ts     # Table, empty state, error, live updates, the job actions, the breakdown, the repair and the confirmations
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
