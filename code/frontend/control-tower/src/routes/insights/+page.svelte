<script lang="ts">
  import { onMount } from 'svelte';
  import WeeklyChart from '#lib/components/organisms/WeeklyChart.svelte';
  import KpiOverview from '#lib/components/organisms/KpiOverview.svelte';
  import { fetchKpis, fetchStock, fetchTrends, subscribeToOrders } from '#lib/api.js';
  import { defaultPeriod } from '#lib/period.js';
  import type { Kpi, StockItem, StockTrend } from '#lib/types.js';

  /** The weeks the KPIs and charts are about (US-CT-34 AC3) */
  const period = defaultPeriod();
  let trends: StockTrend[] = $state([]);
  let kpis: Kpi[] = $state([]);
  /** The SKUs to choose from */
  let stock: StockItem[] = $state([]);
  /** The SKU whose stock level is shown per week (US-CT-34 AC2); '' for none */
  let sku = $state('');
  /** The SKU the loaded trends have the stock level of, so the chart never shows another SKU's numbers */
  let loadedSku = $state('');

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  /** Loads the trends, the SKUs and the KPIs. When one fails, it keeps what it showed. */
  async function load() {
    const thisLoad = ++latestLoad;
    const [trendsResult, stockResult, kpisResult] = await Promise.allSettled([fetchTrends(period, sku), fetchStock(), fetchKpis(period)]);
    // A burst of events starts several loads that can finish in any order: an older one must not overwrite a newer one.
    // A new SKU also starts a new load, so past this line the SKU is still the one this load asked for
    if (thisLoad !== latestLoad) return;
    if (trendsResult.status === 'fulfilled') {
      trends = trendsResult.value;
      loadedSku = sku;
    }
    if (stockResult.status === 'fulfilled') stock = stockResult.value;
    if (kpisResult.status === 'fulfilled') kpis = kpisResult.value;
  }

  onMount(() => {
    load();
    // A new order, delivery or stock level changes the numbers, so the charts and KPIs update without a page reload
    return subscribeToOrders(load);
  });
</script>

<h1>Insights</h1>
<!-- The KPI cards on top, as in the prototype. The period they are about, until the employee can choose one (US-CT-34 AC3) -->
<p class="mb-2 text-sm opacity-70">Last 12 weeks</p>
<KpiOverview {kpis} />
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
