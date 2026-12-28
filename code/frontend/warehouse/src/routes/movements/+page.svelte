<script lang="ts">
  import { onMount } from 'svelte';
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
  import StockMovementsTable from '#lib/components/organisms/StockMovementsTable.svelte';
  import { fetchInventory, fetchStockMovements } from '#lib/api/warehouseApi.js';
  import type { InventoryItem, StockMovement } from '#lib/types/inventory.js';

  let items = $state<InventoryItem[]>([]);
  let selectedSku = $state('');
  let movements = $state<StockMovement[]>([]);
  let loading = $state(true);
  let loadingMovements = $state(false);
  let error = $state<string | null>(null);

  async function loadMovements(sku: string) {
    if (!sku) return;
    loadingMovements = true;
    try {
      movements = await fetchStockMovements(sku);
      error = null;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not load stock movements.';
      movements = [];
    } finally {
      loadingMovements = false;
    }
  }

  async function handleSkuChange(event: Event) {
    const nextSku = (event.currentTarget as HTMLSelectElement).value;
    selectedSku = nextSku;
    await loadMovements(nextSku);
  }

  onMount(async () => {
    try {
      items = await fetchInventory();
      if (items.length > 0) {
        selectedSku = items[0].sku;
        await loadMovements(selectedSku);
      }
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not load inventory.';
    } finally {
      loading = false;
    }
  });
</script>

<PageHeader
  title="Stock movements"
  subtitle="Audit log of restocks, shipments, returns, and store transfers per SKU."
/>

{#if error}
  <p class="mb-4 border-2 border-ink bg-out-bg px-3.5 py-2.5 font-semibold" role="alert">
    Could not load movements: {error}
  </p>
{/if}

{#if loading}
  <p class="text-muted">Loading inventory...</p>
{:else if items.length === 0}
  <p class="text-muted">No inventory items available.</p>
{:else}
  <div class="mb-4 flex flex-wrap items-center gap-3">
    <label for="sku-select" class="text-sm font-semibold">SKU</label>
    <select
      id="sku-select"
      class="border-2 border-ink bg-white px-3 py-1.5 font-mono text-sm shadow-[3px_3px_0_var(--color-ink)]"
      value={selectedSku}
      onchange={handleSkuChange}
    >
      {#each items as item (item.sku)}
        <option value={item.sku}>{item.sku} — {item.product_name}</option>
      {/each}
    </select>
  </div>

  {#if loadingMovements}
    <p class="text-muted">Loading movements...</p>
  {:else}
    <StockMovementsTable {movements} />
  {/if}
{/if}
