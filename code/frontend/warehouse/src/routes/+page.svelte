<script lang="ts">
  import { onMount } from 'svelte';
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
  import StockTable from '#lib/components/organisms/StockTable.svelte';
  import { fetchInventory } from '#lib/api/warehouseApi.js';
  import type { InventoryItem } from '#lib/types/inventory.js';

  const REFRESH_INTERVAL_MS = 5000;

  let items = $state<InventoryItem[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);

  async function loadInventory() {
    try {
      items = await fetchInventory();
      error = null;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not load stock data.';
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void loadInventory();
    const timer = setInterval(() => {
      void loadInventory();
    }, REFRESH_INTERVAL_MS);

    return () => clearInterval(timer);
  });
</script>

<PageHeader
  title="Stock"
  subtitle="Stock levels, reservations, and reorder points per SKU."
/>

{#if error}
  <p class="mb-4 border-2 border-ink bg-out-bg px-3.5 py-2.5 font-semibold" role="alert">
    Could not load stock: {error}
  </p>
{/if}

{#if loading && items.length === 0}
  <p class="text-muted">Loading stock...</p>
{:else}
  <StockTable {items} />
{/if}
