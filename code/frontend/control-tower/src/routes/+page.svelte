<script lang="ts">
  import { onMount } from 'svelte';
  import OrdersTable from '#lib/components/organisms/OrdersTable.svelte';
  import StockCard from '#lib/components/organisms/StockCard.svelte';
  import { fetchOrders, fetchStock, subscribeToOrders } from '#lib/api.js';
  import type { StockItem, TrackedOrder } from '#lib/types.js';

  let orders: TrackedOrder[] = $state([]);
  let stock: StockItem[] = $state([]);

  async function load() {
    [orders, stock] = await Promise.all([fetchOrders(), fetchStock()]);
  }

  onMount(() => {
    load();
    // The API sends a message after every event, so the overview reloads its orders and stock without a page reload
    return subscribeToOrders(load);
  });
</script>

<h1>Orders</h1>
<!-- Orders on the left, the stock in a sidebar on the right, as in the prototype.
     items-start: without it the grid stretches the table to the height of the sidebar -->
<div class="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
  <OrdersTable {orders} />
  <aside>
    <StockCard {stock} />
  </aside>
</div>
