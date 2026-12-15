<script lang="ts">
  import { onMount } from 'svelte';
  import WeeklyChart from '#lib/components/organisms/WeeklyChart.svelte';
  import { fetchStock, fetchTrends, subscribeToOrders } from '#lib/api.js';
  import type { StockItem, StockTrend } from '#lib/types.js';

  let trends: StockTrend[] = $state([]);
  /** The SKUs to choose from */
  let stock: StockItem[] = $state([]);
  /** The SKU whose stock level is shown per week (US-CT-34 AC2); '' for none */
  let sku = $state('');
  /** The SKU the loaded trends have the stock level of, so the chart never shows another SKU's numbers */
  let loadedSku = $state('');

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  /** Loads the trends and the SKUs. When one fails, it keeps what it showed. */
  async function load() {
    const thisLoad = ++latestLoad;
    const [trendsResult, stockResult] = await Promise.allSettled([fetchTrends(sku), fetchStock()]);
    // A burst of events starts several loads that can finish in any order: an older one must not overwrite a newer one.
    // A new SKU also starts a new load, so past this line the SKU is still the one this load asked for
    if (thisLoad !== latestLoad) return;
    if (trendsResult.status === 'fulfilled') {
      trends = trendsResult.value;
      loadedSku = sku;
    }
    if (stockResult.status === 'fulfilled') stock = stockResult.value;
  }

  onMount(() => {
    load();
    // A new order or stock level changes the numbers of this week, so the charts update without a page reload
    return subscribeToOrders(load);
  });
</script>

<h1>Insights</h1>
<!-- Two columns from lg, as in the prototype; the second column is for the next insights -->
<div class="grid items-start gap-6 lg:grid-cols-2">
  <WeeklyChart
    title="Orders per week"
    weeks={trends.map((week) => ({ week_start_date: week.week_start_date, value: week.order_count }))}
  />
  <div>
    <label class="mb-4 inline-block font-semibold">
      SKU
      <select
        class="ml-2 border-2 border-ink bg-white px-2 py-1 font-normal"
        value={sku}
        onchange={(event) => {
          sku = event.currentTarget.value;
          load();
        }}
      >
        <option value="">Choose an SKU</option>
        {#each stock as item (item.sku)}
          <option value={item.sku}>{item.product_name} ({item.sku})</option>
        {/each}
      </select>
    </label>
    <!-- Only once the numbers of this SKU are loaded: until then, or when that load fails, no chart under its name -->
    {#if sku && loadedSku === sku}
      <WeeklyChart
        title="Stock of {sku} per week"
        weeks={trends.map((week) => ({ week_start_date: week.week_start_date, value: week.stock_level ?? null }))}
      />
    {/if}
  </div>
</div>
