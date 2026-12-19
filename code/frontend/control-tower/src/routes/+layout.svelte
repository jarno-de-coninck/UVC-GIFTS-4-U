<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import favicon from '#lib/assets/favicon.svg';
  import AppHeader from '#lib/components/organisms/AppHeader.svelte';
  import { fetchUnreadCount, subscribeToOrders } from '#lib/api.js';
  import type { LayoutProps } from './$types';
  import '../app.css';

  let { children }: LayoutProps = $props();

  /** How many notifications are unread, for the menu on every page (US-CT-27 AC5) */
  let unread = $state(0);

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  /** Loads the number of unread notifications. When that fails, the last number stays until the next live update. */
  async function loadUnread() {
    const thisLoad = ++latestLoad;
    try {
      const count = await fetchUnreadCount();
      // A burst of events starts several loads that can finish in any order: an older one must not overwrite a newer one
      if (thisLoad === latestLoad) unread = count;
    } catch {
      // Keeps the last number
    }
  }

  onMount(() => {
    loadUnread();
    // The API sends a message after every event and every read notification, so the number is always up to date
    return subscribeToOrders(loadUnread);
  });
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
</svelte:head>

<AppHeader path={page.url.pathname} {unread} />

<!-- Wide enough for the orders table on a desktop screen, without lines that run across a whole ultrawide monitor -->
<main class="mx-auto max-w-[1600px] p-6 lg:px-10">
  {@render children()}
</main>
