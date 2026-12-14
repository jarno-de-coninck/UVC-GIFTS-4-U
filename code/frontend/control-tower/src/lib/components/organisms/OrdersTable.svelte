<script lang="ts">
  import OrderRow from './OrderRow.svelte';
  import type { TrackedOrder } from '#lib/types.js';

  // US-CT-13 passes another text for an empty filter
  let { orders, emptyMessage = 'No open orders' }: { orders: TrackedOrder[]; emptyMessage?: string } = $props();
</script>

{#if orders.length > 0}
  <table class="w-full border-collapse border-2 border-ink bg-white">
    <thead>
      <tr>
        <th class="border-b-2 border-ink p-2 text-left">Order</th>
        <th class="border-b-2 border-ink p-2 text-left">Customer</th>
        <th class="border-b-2 border-ink p-2 text-left">SKU</th>
        <th class="border-b-2 border-ink p-2 text-left">Status</th>
        <th class="border-b-2 border-ink p-2 text-left">Promised</th>
        <th class="border-b-2 border-ink p-2 text-left">Last update</th>
        <th class="border-b-2 border-ink p-2 text-left">Partner</th>
      </tr>
    </thead>
    <tbody>
      {#each orders as order (order.order_id)}
        <OrderRow {order} />
      {/each}
    </tbody>
  </table>
{:else}
  <p class="border-2 border-ink bg-white p-2">{emptyMessage}</p>
{/if}
