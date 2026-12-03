<script lang="ts">
  import favicon from '#lib/assets/favicon.svg';
  import AppHeader from '#lib/components/organisms/AppHeader.svelte';
  import type { LayoutProps } from './$types';
  import '../app.css';

  let { children }: LayoutProps = $props();
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
</svelte:head>

<AppHeader />

<main>
  {@render children()}
</main>

<style>
  main {
    max-width: 1200px;
    margin: 0 auto;
    padding: 24px;
  }
</style>
