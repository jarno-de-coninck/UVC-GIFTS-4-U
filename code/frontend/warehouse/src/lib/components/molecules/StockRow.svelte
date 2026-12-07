<script lang="ts">
  import StatusBadge from '../atoms/StatusBadge.svelte';
  import { getStockStatus, type InventoryItem, type StockStatus } from '#lib/types/inventory.js';

  interface Props {
    item: InventoryItem;
  }

  let { item }: Props = $props();

  const status = $derived(getStockStatus(item));

  const rowBg: Record<StockStatus, string> = {
    ok: 'bg-white',
    low: 'bg-low-bg',
    out: 'bg-out-bg'
  };
</script>

<tr class="border-t-2 border-ink {rowBg[status]}">
  <td class="px-3.5 py-2.5 font-mono text-[13px] font-semibold">{item.sku}</td>
  <td class="px-3.5 py-2.5 font-semibold">{item.product_name}</td>
  <td class="px-3.5 py-2.5 text-right tabular-nums">{item.quantity_on_hand}</td>
  <td class="px-3.5 py-2.5 text-right text-muted tabular-nums">{item.quantity_reserved}</td>
  <td class="px-3.5 py-2.5 text-right font-semibold tabular-nums">{item.quantity_available}</td>
  <td class="px-3.5 py-2.5 text-right text-muted tabular-nums">{item.reorder_point}</td>
  <td class="px-3.5 py-2.5"><StatusBadge {status} /></td>
</tr>
