<script lang="ts">
  import favicon from '#lib/assets/favicon.svg';
  import AppHeader from '#lib/components/organisms/AppHeader.svelte';
  import AppFooter from '#lib/components/organisms/AppFooter.svelte';
  import type { LayoutProps } from './$types';
  import '../app.css';

  let { children }: LayoutProps = $props();
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
</svelte:head>

<!-- Every page has the same header and footer (US-WS-22 AC1); the footer stays at the bottom of short pages -->
<div class="flex min-h-screen flex-col">
  <AppHeader />

  <main class="mx-auto w-full max-w-[1200px] flex-1 p-6">
    {@render children()}
  </main>

  <AppFooter />
</div>
