<script lang="ts">
  import { onMount } from 'svelte';
  import OrdersTable from '#lib/components/organisms/OrdersTable.svelte';
  import { fetchOrders, subscribeToOrders } from '#lib/api.js';
  import type { TrackedOrder } from '#lib/types.js';

  let orders: TrackedOrder[] = $state([]);

  async function load() {
    orders = await fetchOrders();
  }

  onMount(() => {
    load();
    // The API sends a message after every event, so the overview reloads its orders without a page reload
    return subscribeToOrders(load);
  });
</script>

<h1>Orders</h1>
<OrdersTable {orders} />
