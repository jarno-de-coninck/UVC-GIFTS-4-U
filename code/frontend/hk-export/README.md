# hk-export

The HK Export frontend for GIFTS-4-U, for Hong Kong Novelty Goods, the supplier that restocks the warehouse. It is a SvelteKit (Svelte 5, TypeScript) single-page app (HK-TR001), styled with Tailwind CSS v4 like the Control Tower frontend. It only talks to `hk-export-service` through the API gateway (`/api/hk-export`).

For now it shows an empty "Restock orders" page; the table with the restock orders follows in CODE-HK-19.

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

## Structure (Atomic Design)

```text
src/
├── app.html                # HTML shell with the fonts
├── app.css                 # Tailwind import, the prototype colours and fonts (@theme) and base styles
├── lib/
│   ├── api/hkApi.ts        # getHkApiBase(): the HK Export API base URL
│   ├── assets/favicon.svg
│   ├── components/
│   │   ├── molecules/PageHeader.svelte   # Page title with an optional subtitle
│   │   └── organisms/AppHeader.svelte    # GIFTS-4-U HK EXPORT logo and the navigation
│   └── index.ts            # Exports of src/lib, imported as #lib
└── routes/
    ├── +layout.svelte      # AppHeader around every page
    ├── +layout.ts          # Browser only, no server-side rendering
    └── +page.svelte        # The Restock orders page
tests/
├── components/organisms/AppHeader.test.ts  # Brand and the current page in the navigation
├── lib/hkApi.test.ts       # Default gateway path, configured URL, trailing slashes
└── routes/page.test.ts     # The Restock orders heading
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
