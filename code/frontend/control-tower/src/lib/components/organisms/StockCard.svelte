<script lang="ts">
  import type { StockItem } from '#lib/types.js';

  let { stock }: { stock: StockItem[] } = $props();
</script>

<!-- The "Warehouse stock" card in the sidebar of the overview, as in the prototype -->
<section class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 class="mb-2 font-display text-[19px] leading-tight">Warehouse stock</h2>
  {#each stock as item (item.sku)}
    <div class="mb-2.5 flex items-start justify-between gap-3">
      <div>
        <div>{item.product_name}</div>
        <div class="text-sm opacity-70">{item.sku}</div>
      </div>
      <span class="text-sm opacity-70">{item.current_stock}</span>
    </div>
  {:else}
    <p class="text-sm opacity-70">No stock levels received yet</p>
  {/each}
</section>
