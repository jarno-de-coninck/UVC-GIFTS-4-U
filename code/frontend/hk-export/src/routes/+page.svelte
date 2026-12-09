<script lang="ts">
  import { onMount } from 'svelte';
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
  import RestockOrderTable from '#lib/components/organisms/RestockOrderTable.svelte';
  import { fetchRestockOrders } from '#lib/api/hkApi.js';
  import type { RestockOrder } from '#lib/types.js';

  // null while loading, so the empty state only shows once the API answered with no orders
  let orders: RestockOrder[] | null = $state(null);
  let failed = $state(false);

  onMount(async () => {
    try {
      orders = await fetchRestockOrders();
    } catch {
      failed = true;
    }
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
