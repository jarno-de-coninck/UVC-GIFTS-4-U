<script lang="ts">
  import { onMount, tick } from 'svelte';
  import OrdersTable from '#lib/components/organisms/OrdersTable.svelte';
  import StockCard from '#lib/components/organisms/StockCard.svelte';
  import RestockCard from '#lib/components/organisms/RestockCard.svelte';
  import StatusFilter from '#lib/components/molecules/StatusFilter.svelte';
  import Pagination, { PAGE_SIZES, type PageSize } from '#lib/components/molecules/Pagination.svelte';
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

  /** Where the browser keeps the selected page size, so a reload shows as many orders per page. */
  const PAGE_SIZE_KEY = 'control-tower.page-size';

  /** The saved page size, or the default when nothing or no size of the dropdown is saved. */
  function savedPageSize(): PageSize {
    try {
      const saved = Number(localStorage.getItem(PAGE_SIZE_KEY));
      return PAGE_SIZES.find((size) => size === saved) ?? PAGE_SIZES[0];
    } catch {
      // The browser blocks storage: start with the default page size instead of breaking the page
      return PAGE_SIZES[0];
    }
  }

  /**
   * Where the browser keeps the page shown, so coming back from an order, by Back or by a link, shows the same page.
   * sessionStorage: only for this tab, so a new tab starts on the first page.
   */
  const PAGE_KEY = 'control-tower.page';

  /**
   * The saved page, or 1 when nothing or no page number is saved.
   * A page past the last one is fine: the first load moves to the last page.
   */
  function savedPage(): number {
    try {
      return Math.max(1, Math.floor(Number(sessionStorage.getItem(PAGE_KEY))) || 1);
    } catch {
      // The browser blocks storage: start on the first page instead of breaking the page
      return 1;
    }
  }

  let orders: TrackedOrder[] = $state([]);
  let stock: StockItem[] = $state([]);
  let restocks: RestockOverview[] = $state([]);
  /** The status filter: only the orders with this status, or '' for all open orders. */
  let status: OrderStatus | '' = $state(savedStatus());
  /** The page of orders shown, counted from 1 (US-CT-01 AC1). */
  let page = $state(savedPage());
  let pageSize: PageSize = $state(savedPageSize());
  /** How many open orders there are on all pages together. */
  let total = $state(0);

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;
  /**
   * The page the newest load asked for. A live update during Previous or Next loads this page, not the page shown:
   * the newer load throws away the result of the older one, so the click would be lost.
   */
  let requestedPage = savedPage();

  /**
   * Loads one page of orders, the stock and the restock orders side by side.
   * allSettled: when one fails, the others still update and the failed one keeps its last list, on its own page.
   *
   * @param nextPage - The page of orders to show; by default the page asked for last, e.g. after a live update.
   */
  async function load(nextPage = requestedPage) {
    requestedPage = nextPage;
    const thisLoad = ++latestLoad;
    const [ordersResult, stockResult, restocksResult] = await Promise.allSettled([
      fetchOrders(status, nextPage, pageSize),
      fetchStock(),
      fetchRestockOrders()
    ]);
    // A burst of events starts several loads that can finish in any order: an older one must not overwrite a newer one
    if (thisLoad !== latestLoad) return;
    if (stockResult.status === 'fulfilled') stock = stockResult.value;
    if (restocksResult.status === 'fulfilled') restocks = restocksResult.value;
    if (ordersResult.status !== 'fulfilled') return;
    const lastPage = Math.max(1, Math.ceil(ordersResult.value.total / pageSize));
    // Delivered orders left the list and emptied this page: show the new last page instead of "No open orders"
    if (nextPage > lastPage) return load(lastPage);
    page = nextPage;
    orders = ordersResult.value.data;
    total = ordersResult.value.total;
  }

  /** The bar with Previous and Next, to keep it in place on screen; null once the overview is left. */
  let pagingBar: HTMLElement | null = null;

  /**
   * Shows another page and keeps Previous and Next under the mouse, also when the new page is longer or shorter,
   * so the employee can click again without scrolling.
   */
  async function showPage(nextPage: number) {
    // Previous and Next are in the bar, so it is there when one is clicked
    const before = pagingBar!.getBoundingClientRect().top;
    await load(nextPage);
    // Waits until the new rows are on screen, so the bar is measured where it ended up
    await tick();
    // The overview was left during the load: there is no bar to keep in place, and the other page must not scroll
    if (!pagingBar) return;
    window.scrollBy(0, pagingBar.getBoundingClientRect().top - before);
  }

  /** Empties the list before a load from page 1, because the old orders don't match the new filter or page size. */
  function reloadFromFirstPage() {
    // A failed load must not leave them on screen either
    orders = [];
    total = 0;
    // Also before the load: an empty list is one page, so Previous must not stay enabled when the load fails
    page = 1;
    load(1);
  }

  /** Shows the orders of another status: the API filters, so every page of orders is searched. */
  function selectStatus(value: OrderStatus | '') {
    status = value;
    try {
      localStorage.setItem(FILTER_KEY, value);
    } catch {
      // The browser blocks storage: the filter still works, it just isn't remembered after a reload
    }
    reloadFromFirstPage();
  }

  /** Shows another number of orders per page, from the first page. */
  function selectPageSize(value: PageSize) {
    pageSize = value;
    try {
      localStorage.setItem(PAGE_SIZE_KEY, String(value));
    } catch {
      // The browser blocks storage: the page size still works, it just isn't remembered after a reload
    }
    reloadFromFirstPage();
  }

  // Saves every page shown, in one place. An effect, so it stops when the overview is left
  $effect(() => {
    try {
      sessionStorage.setItem(PAGE_KEY, String(page));
    } catch {
      // The browser blocks storage: paging still works, it just starts on the first page again
    }
  });

  onMount(() => {
    load();
    // The API sends a message after every event, restock events too, so the overview reloads everything without a page reload
    return subscribeToOrders(load);
  });
</script>

<h1>Orders</h1>
<!-- Orders on the left, the stock in a sidebar on the right, as in the prototype.
     The sidebar has a fixed width, so a wider screen gives all extra room to the table.
     Below 1350px it goes under the table, because next to it the table wouldn't fit. A 1366px laptop has them side by side.
     items-start: without it the grid stretches the table to the height of the sidebar -->
<div class="grid items-start gap-6 min-[1350px]:grid-cols-[1fr_380px]">
  <!-- min-w-0: lets the column get narrower than the table, so the table scrolls instead of the page -->
  <div class="min-w-0">
    <StatusFilter bind:value={() => status, selectStatus} />
    <!-- With a filter, the message says why the list is empty (US-CT-13 AC3) -->
    <OrdersTable {orders} emptyMessage={status ? 'No open orders with this status' : undefined} />
    <div bind:this={pagingBar}>
      <Pagination {page} {pageSize} {total} onpagechange={showPage} onpagesizechange={selectPageSize} />
    </div>
  </div>
  <!-- The restock orders under the stock, as in the prototype -->
  <aside class="flex flex-col gap-6">
    <StockCard {stock} />
    <RestockCard {restocks} {stock} />
  </aside>
</div>
