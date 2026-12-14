<script lang="ts">
  import { onMount } from 'svelte';
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
  import RestockOrderTable from '#lib/components/organisms/RestockOrderTable.svelte';
  import { fetchRestockOrders, subscribeToRestockOrders } from '#lib/api/hkApi.js';
  import type { RestockOrder } from '#lib/types.js';

  // null while loading, so the empty state only shows once the API answered with no orders
  let orders: RestockOrder[] | null = $state(null);
  let failed = $state(false);

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  async function load() {
    const thisLoad = ++latestLoad;
    try {
      const loaded = await fetchRestockOrders();
      // Several changes in a burst start loads that can finish in any order: an older one must not overwrite a newer one
      if (thisLoad !== latestLoad) return;
      orders = loaded;
      failed = false;
    } catch {
      // A failed reload keeps the last list; the error only shows when there is nothing to show
      if (thisLoad === latestLoad && orders === null) failed = true;
    }
  }

  onMount(() => {
    load();
    // The API sends a message after every saved change, so the table reloads without a page reload
    return subscribeToRestockOrders(load);
  });
</script>

<PageHeader
  title="Restock orders"
  subtitle="Restock orders from the GIFTS-4-U warehouse, with their status and expected delivery date."
/>

{#if failed}
  <p role="alert" class="border-2 border-ink bg-yellow p-3 font-semibold">
    The restock orders could not be loaded. Check that the HK Export API is running and try again.
  </p>
{:else if orders?.length === 0}
  <p class="text-muted">No restock orders yet. They appear here as soon as the warehouse orders new stock.</p>
{:else if orders}
  <RestockOrderTable {orders} />
{/if}
