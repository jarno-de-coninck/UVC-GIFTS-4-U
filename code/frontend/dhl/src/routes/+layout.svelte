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

<main class="mx-auto max-w-[1200px] p-6">
  {@render children()}
</main>
