# printz

The PRINTZ frontend for GIFTS-4-U, for the PRINTZ employees who print the personalised products. It is a SvelteKit (Svelte 5, TypeScript) single-page app (PZ-TR001, US-PZ-07), styled with Tailwind CSS v4 like the HK Export and Control Tower frontends. It only talks to `printz-service` through the API gateway (`/api/printz`).

For now the app has one page, "Print queue", with an empty state (US-PZ-07 AC1). The print jobs are added once `printz-service` has an endpoint for them.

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
│   ├── api/printzApi.ts    # getPrintzApiBase(): the base URL of the PRINTZ API
│   ├── assets/favicon.svg
│   ├── components/
│   │   ├── molecules/PageHeader.svelte   # Page title with an optional subtitle
│   │   └── organisms/AppHeader.svelte    # GIFTS-4-U PRINTZ logo and the navigation
│   └── index.ts            # Exports of src/lib, imported as #lib
└── routes/
    ├── +layout.svelte      # AppHeader around every page
    ├── +layout.ts          # Browser only, no server-side rendering
    └── +page.svelte        # The Print queue page, with an empty state for now
tests/
├── components/
│   ├── molecules/PageHeader.test.ts      # Title as heading, optional subtitle
│   └── organisms/AppHeader.test.ts       # Brand and the current page in the navigation
├── lib/printzApi.test.ts   # Default, configured and trailing-slash base URL
└── routes/page.test.ts     # Heading and the empty state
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
