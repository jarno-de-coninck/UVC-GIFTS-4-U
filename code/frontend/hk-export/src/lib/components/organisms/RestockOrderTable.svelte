<script lang="ts">
  import StatusBadge from '../atoms/StatusBadge.svelte';
  import { formatDate } from '#lib/format.js';
  import type { RestockOrder } from '#lib/types.js';

  /** The restock orders as a table, one row per order (US-HK-06 AC1). */
  let { orders }: { orders: RestockOrder[] } = $props();
</script>

<!-- Scrolls sideways on small screens instead of squeezing the columns -->
<div class="overflow-x-auto">
  <table class="w-full border-collapse border-2 border-ink bg-white">
    <thead>
      <tr>
        <th class="border-b-2 border-ink p-2 text-left">Restock order</th>
        <th class="border-b-2 border-ink p-2 text-left">SKU</th>
        <th class="border-b-2 border-ink p-2 text-right">Quantity</th>
        <th class="border-b-2 border-ink p-2 text-left">Status</th>
        <th class="border-b-2 border-ink p-2 text-left">Expected delivery</th>
      </tr>
    </thead>
    <tbody>
      {#each orders as order (order.restock_order_id)}
        <tr>
          <td class="border-b border-gray-300 p-2 font-mono text-sm">{order.restock_order_id}</td>
          <td class="border-b border-gray-300 p-2 whitespace-nowrap">{order.sku}</td>
          <td class="border-b border-gray-300 p-2 text-right">{order.quantity_ordered}</td>
          <td class="border-b border-gray-300 p-2"><StatusBadge status={order.status} /></td>
          <td class="border-b border-gray-300 p-2 whitespace-nowrap">{formatDate(order.expected_delivery_date)}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
