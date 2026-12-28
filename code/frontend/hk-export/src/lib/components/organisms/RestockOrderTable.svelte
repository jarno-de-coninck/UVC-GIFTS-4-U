<script lang="ts">
  import StatusBadge from '../atoms/StatusBadge.svelte';
  import { formatDate } from '#lib/format.js';
  import type { RestockOrder } from '#lib/types.js';

  /**
   * The restock orders as a table, one row per order (US-HK-06 AC1), with a Dispatch button (US-HK-06 AC3)
   * and a Dispatch delay button (US-HK-07 AC1) on every order that still has items open.
   * The page sends the requests; the table only shows them.
   */
  let {
    orders,
    dispatching = null,
    ondispatch = () => {},
    ondelay = () => {}
  }: {
    orders: RestockOrder[];
    /** The restock_order_id of the order that is being dispatched; every Dispatch button is disabled meanwhile. */
    dispatching?: string | null;
    ondispatch?: (order: RestockOrder) => void;
    ondelay?: (order: RestockOrder) => void;
  } = $props();

  /** A DISPATCHED order has nothing left to send or delay. */
  const canDispatch = (order: RestockOrder) => order.status === 'CONFIRMED' || order.status === 'PARTIALLY_DISPATCHED';
</script>

<!-- Scrolls sideways on small screens instead of squeezing the columns. Relative, so the absolutely
     positioned sr-only texts of the buttons stay inside it instead of widening the whole page -->
<div class="relative overflow-x-auto">
  <table class="w-full border-collapse border-2 border-ink bg-white">
    <thead>
      <tr>
        <th class="border-b-2 border-ink p-2 text-left">Restock order</th>
        <th class="border-b-2 border-ink p-2 text-left">SKU</th>
        <th class="border-b-2 border-ink p-2 text-right">Quantity</th>
        <th class="border-b-2 border-ink p-2 text-left">Status</th>
        <th class="border-b-2 border-ink p-2 text-left">Expected delivery</th>
        <th class="border-b-2 border-ink p-2 text-left">Action</th>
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
          <td class="border-b border-gray-300 p-2">
            {#if canDispatch(order)}
              <div class="flex gap-2">
                <!-- Same look as the Control Tower buttons, smaller so it fits in a row -->
                <button
                  type="button"
                  class="border-2 border-ink bg-yellow px-3 py-1 font-semibold whitespace-nowrap shadow-[3px_3px_0_var(--color-ink)] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-[1px_1px_0_var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={dispatching !== null}
                  onclick={() => ondispatch(order)}
                >
                  {dispatching === order.restock_order_id ? 'Dispatching...' : 'Dispatch'}
                  <!-- Read out by screen readers only, so they know which order; the visible text stays part of the name -->
                  <span class="sr-only">{order.sku}</span>
                </button>
                <!-- White, so the main action Dispatch stays the one that stands out -->
                <button
                  type="button"
                  class="border-2 border-ink bg-white px-3 py-1 font-semibold whitespace-nowrap shadow-[3px_3px_0_var(--color-ink)] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-[1px_1px_0_var(--color-ink)]"
                  onclick={() => ondelay(order)}
                >
                  Dispatch delay
                  <span class="sr-only">{order.sku}</span>
                </button>
              </div>
            {/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
