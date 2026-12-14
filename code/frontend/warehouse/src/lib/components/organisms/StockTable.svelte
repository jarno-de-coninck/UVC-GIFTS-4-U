<script lang="ts">
  import StockRow from '../molecules/StockRow.svelte';
  import type { InventoryItem } from '#lib/types/inventory.js';

  interface Props {
    items: InventoryItem[];
  }

  let { items }: Props = $props();
</script>

<div class="overflow-x-auto border-2 border-ink bg-white shadow-[4px_4px_0_var(--color-ink)]">
  <table class="w-full border-collapse text-left text-[15px]">
    <thead>
      <tr class="bg-ink text-xs tracking-wider text-white uppercase">
        <th class="px-3.5 py-2.5 font-semibold">SKU</th>
        <th class="px-3.5 py-2.5 font-semibold">Product</th>
        <th class="px-3.5 py-2.5 text-right font-semibold">In stock</th>
        <th class="px-3.5 py-2.5 text-right font-semibold">Reserved</th>
        <th class="px-3.5 py-2.5 text-right font-semibold">Available</th>
        <th class="px-3.5 py-2.5 text-right font-semibold">Reorder point</th>
        <th class="px-3.5 py-2.5 font-semibold">Status</th>
      </tr>
    </thead>
    <tbody>
      {#if items.length === 0}
        <tr>
          <td colspan="7" class="px-3.5 py-6 text-center text-muted">No stock items loaded yet.</td>
        </tr>
      {:else}
        {#each items as item (item.sku)}
          <StockRow {item} />
        {/each}
      {/if}
    </tbody>
  </table>
</div>
