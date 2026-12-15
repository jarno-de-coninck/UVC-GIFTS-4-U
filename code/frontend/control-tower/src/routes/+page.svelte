<script lang="ts">
  import { onMount } from 'svelte';
  import OrdersTable from '#lib/components/organisms/OrdersTable.svelte';
  import StockCard from '#lib/components/organisms/StockCard.svelte';
  import RestockCard from '#lib/components/organisms/RestockCard.svelte';
  import StatusFilter from '#lib/components/molecules/StatusFilter.svelte';
  import { fetchOrders, fetchRestockOrders, fetchStock, subscribeToOrders } from '#lib/api.js';
  import { STATUS, type OrderStatus } from '#lib/status.js';
  import type { RestockOverview, StockItem, TrackedOrder } from '#lib/types.js';

  /** Where the browser keeps the selected status, so a reload shows the same filter (US-CT-13 AC5). */
  const FILTER_KEY = 'control-tower.status-filter';

  /**
   * The saved status filter, or '' for all open orders. Also '' when the saved value is no status the overview
   * filters on, e.g. from an older version, so the page never starts with a filter the dropdown doesn't have.
   * localStorage is there, because the page only runs in the browser (ssr = false).
   */
  function savedStatus(): OrderStatus | '' {
    try {
      const saved = localStorage.getItem(FILTER_KEY) ?? '';
      return Object.hasOwn(STATUS, saved) && saved !== 'DELIVERED' ? (saved as OrderStatus) : '';
    } catch {
      // The browser blocks storage (e.g. "Block all cookies"): start with all statuses instead of breaking the page
      return '';
    }
  }

  let orders: TrackedOrder[] = $state([]);
  let stock: StockItem[] = $state([]);
  let restocks: RestockOverview[] = $state([]);
  /** The status filter: only the orders with this status, or '' for all open orders. */
  let status: OrderStatus | '' = $state(savedStatus());

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  /** Loads orders, stock and restock orders side by side. allSettled: when one fails, the others still update and the failed one keeps its last list */
  async function load() {
    const thisLoad = ++latestLoad;
    const [ordersResult, stockResult, restocksResult] = await Promise.allSettled([
      fetchOrders(status),
      fetchStock(),
      fetchRestockOrders()
    ]);
    // A burst of events starts several loads that can finish in any order: an older one must not overwrite a newer one
    if (thisLoad !== latestLoad) return;
    if (ordersResult.status === 'fulfilled') orders = ordersResult.value.data;
    if (stockResult.status === 'fulfilled') stock = stockResult.value;
    if (restocksResult.status === 'fulfilled') restocks = restocksResult.value;
  }

  /** Shows the orders of another status: the API filters, so every page of orders is searched. */
  function selectStatus(value: OrderStatus | '') {
    status = value;
    try {
      localStorage.setItem(FILTER_KEY, value);
    } catch {
      // The browser blocks storage: the filter still works, it just isn't remembered after a reload
    }
    // The orders of the old status don't match the new filter, so a failed load must not leave them on screen
    orders = [];
    load();
  }

  onMount(() => {
    load();
    // The API sends a message after every event, restock events too, so the overview reloads everything without a page reload
    return subscribeToOrders(load);
  });
</script>

<h1>Orders</h1>
<!-- Orders on the left, the stock in a sidebar on the right, as in the prototype.
     From xl the sidebar has a fixed width, so a wider screen gives all extra room to the table.
     On smaller laptops it stays a third, because a fixed sidebar would leave the table too little room.
     items-start: without it the grid stretches the table to the height of the sidebar -->
<div class="grid items-start gap-6 lg:grid-cols-[2fr_1fr] xl:grid-cols-[1fr_380px]">
  <div>
    <StatusFilter bind:value={() => status, selectStatus} />
    <!-- With a filter, the message says why the list is empty (US-CT-13 AC3) -->
    <OrdersTable {orders} emptyMessage={status ? 'No open orders with this status' : undefined} />
  </div>
  <!-- The restock orders under the stock, as in the prototype -->
  <aside class="flex flex-col gap-6">
    <StockCard {stock} />
    <RestockCard {restocks} {stock} />
  </aside>
</div>
