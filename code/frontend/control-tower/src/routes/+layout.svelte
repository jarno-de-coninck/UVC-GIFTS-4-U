<script lang="ts">
  import { page } from '$app/state';
  import favicon from '#lib/assets/favicon.svg';
  import AppHeader from '#lib/components/organisms/AppHeader.svelte';
  import type { LayoutProps } from './$types';
  import '../app.css';

  let { children }: LayoutProps = $props();
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
</svelte:head>

<AppHeader path={page.url.pathname} />

<!-- Wide enough for the orders table on a desktop screen, without lines that run across a whole ultrawide monitor -->
<main class="mx-auto max-w-[1600px] p-6 lg:px-10">
  {@render children()}
</main>
