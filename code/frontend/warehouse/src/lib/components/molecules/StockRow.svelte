<script lang="ts">
  import StatusBadge from '../atoms/StatusBadge.svelte';
  import { getStockStatus, type InventoryItem } from '#lib/types/inventory.js';

  interface Props {
    item: InventoryItem;
  }

  let { item }: Props = $props();

  const status = $derived(getStockStatus(item));
</script>

<tr class="row row-{status}">
  <td class="sku">{item.sku}</td>
  <td class="name">{item.product_name}</td>
  <td class="num">{item.quantity_on_hand}</td>
  <td class="num muted">{item.quantity_reserved}</td>
  <td class="num strong">{item.quantity_available}</td>
  <td class="num muted">{item.reorder_point}</td>
  <td><StatusBadge {status} /></td>
</tr>

<style>
  .row td {
    padding: 10px 14px;
    border-top: 2px solid var(--ink);
  }

  .row-ok {
    background: var(--surface);
  }

  .row-low {
    background: var(--low-bg);
  }

  .row-out {
    background: var(--out-bg);
  }

  .sku {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
    font-weight: 600;
  }

  .name {
    font-weight: 600;
  }

  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .muted {
    color: var(--muted);
  }

  .strong {
    font-weight: 600;
  }
</style>
