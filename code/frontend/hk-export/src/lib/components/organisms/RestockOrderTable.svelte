<script lang="ts">
  import StatusBadge from '../atoms/StatusBadge.svelte';
  import { formatDate } from '#lib/format.js';
  import type { RestockOrder } from '#lib/types.js';

  /**
   * The restock orders as a table, one row per order (US-HK-06 AC1), with a Dispatch button on every order
   * that still has items open (US-HK-06 AC3). The page sends the request; the table only shows it.
   */
  let {
    orders,
    dispatching = null,
    ondispatch = () => {}
  }: {
    orders: RestockOrder[];
    /** The restock_order_id of the order that is being dispatched; every button is disabled meanwhile. */
    dispatching?: string | null;
    ondispatch?: (order: RestockOrder) => void;
  } = $props();

  /** A DISPATCHED order has nothing left to send. */
  const canDispatch = (order: RestockOrder) => order.status === 'CONFIRMED' || order.status === 'PARTIALLY_DISPATCHED';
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
            {/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
