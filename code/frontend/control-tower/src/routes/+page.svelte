<script lang="ts">
  import { onMount } from 'svelte';
  import OrdersTable from '#lib/components/organisms/OrdersTable.svelte';
  import { fetchOrders } from '#lib/api.js';
  import type { TrackedOrder } from '#lib/types.js';

  let orders: TrackedOrder[] = $state([]);

  onMount(async () => {
    orders = await fetchOrders();
  });
</script>

<h1>Orders</h1>
<OrdersTable {orders} />
