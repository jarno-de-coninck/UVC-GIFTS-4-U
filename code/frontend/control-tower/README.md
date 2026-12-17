# control-tower

The Control Tower frontend: the page where the team follows every order through the supply chain. It is a SvelteKit (Svelte 5) single-page app that runs only in the browser and will get its data from `control-tower-service` through the API gateway. For now it shows an empty Orders page. See [products/requirements.md](../../../products/requirements.md) for the Control Tower requirements and [products/prototype.md](../../../products/prototype.md) for the design it follows.

## Quick Start

Needs Node.js 24.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Scripts

```bash
npm run dev      # Start with hot reload on http://localhost:5173
npm run build    # Build the static app into build/
npm run preview  # Serve the build locally
npm test         # Run the Vitest tests in tests/
npm run lint     # Run ESLint
npm run check    # Run svelte-check: types and Svelte warnings of every component
```

## Browser check

The Control Tower works in the latest Chrome, Edge and Firefox on a screen of 1366×768 (CT-NFR007, US-CT-45). The tests run in jsdom, which has no layout, so check this by hand in every browser after a change to the layout:

1. Start everything with `docker compose up --build -d` in `code/backend` and open http://localhost:8080.
2. Open the DevTools and set the window to 1366×768: the device toolbar in Chrome and Edge, responsive design mode in Firefox (both `Ctrl+Shift+M`).
3. Check:
   - Overview: the orders load, the status filter works and there is no horizontal scrollbar
   - Live update: change the priority of an order in another window; the overview shows it without a reload
   - Order detail page: the timeline, the issues and the actions
   - Insights: the KPIs, the trends and the stock
   - The fonts (IBM Plex Sans, Archivo Black) and the Material Icons show
   - The console shows no errors

Firefox does not wrap a line between a hyphen and a digit, so long codes like `G4U-2026-000123` go through the `BreakAtHyphens` atom, which lets them wrap after every hyphen in every browser.
