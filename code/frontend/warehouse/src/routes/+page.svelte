<script lang="ts">
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
  import StockTable from '#lib/components/organisms/StockTable.svelte';
  import type { InventoryItem } from '#lib/types/inventory.js';

  const items: InventoryItem[] = [];
</script>

<PageHeader
  title="Stock"
  subtitle="Stock levels, reservations, and reorder points per SKU."
/>

<StockTable {items} />
