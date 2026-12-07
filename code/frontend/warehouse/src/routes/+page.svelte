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
  <p class="error-banner" role="alert">Could not load stock: {error}</p>
{/if}

{#if loading && items.length === 0}
  <p class="status-note">Loading stock...</p>
{:else}
  <StockTable {items} />
{/if}

<style>
  .error-banner {
    margin: 0 0 16px;
    padding: 10px 14px;
    background: var(--out-bg);
    border: 2px solid var(--ink);
    font-weight: 600;
  }

  .status-note {
    color: var(--muted);
  }
</style>
