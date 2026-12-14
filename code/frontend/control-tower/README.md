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
