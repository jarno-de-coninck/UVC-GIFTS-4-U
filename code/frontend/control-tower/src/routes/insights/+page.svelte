<script lang="ts">
  import { onMount } from 'svelte';
  import WeeklyChart from '#lib/components/organisms/WeeklyChart.svelte';
  import KpiOverview from '#lib/components/organisms/KpiOverview.svelte';
  import PartnerPerformanceTable from '#lib/components/organisms/PartnerPerformanceTable.svelte';
  import PeriodPicker from '#lib/components/molecules/PeriodPicker.svelte';
  import { fetchKpis, fetchPartnerPerformance, fetchStock, fetchTrends, subscribeToOrders } from '#lib/api.js';
  import { defaultPeriod, periodProblem } from '#lib/period.js';
  import type { Kpi, PartnerPerformance, StockItem, StockTrend } from '#lib/types.js';

  /** The weeks the KPIs and charts are about (US-CT-34 AC3), by default the last 12 weeks */
  let period = $state(defaultPeriod());
  let trends: StockTrend[] = $state([]);
  let kpis: Kpi[] = $state([]);
  /** The delays and errors per company (US-CT-36); empty until they are loaded */
  let performance: PartnerPerformance[] = $state([]);
  /** The period those numbers are about, so a company's list always matches them, also while the chosen period is wrong or still loading */
  let performancePeriod = $state.raw(defaultPeriod());
  /** The SKUs to choose from */
  let stock: StockItem[] = $state([]);
  /** The SKU whose stock level is shown per week (US-CT-34 AC2); '' for none */
  let sku = $state('');
  /** The SKU the loaded trends have the stock level of, so the chart never shows another SKU's numbers */
  let loadedSku = $state('');

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  /** Why the API would refuse the chosen period, such as a cleared date; '' when it is fine */
  const problem = $derived(periodProblem(period));

  /** Loads the trends, the SKUs, the KPIs and the delays and errors per company. When one fails, it keeps what it showed. */
  async function load() {
    // The API would refuse the period: keep what is shown, the message says what to change
    if (problem) return;
    const thisLoad = ++latestLoad;
    // The dates of this moment, not the live state that changes with the next pick
    const asked = $state.snapshot(period);
    const [trendsResult, stockResult, kpisResult, performanceResult] = await Promise.allSettled([
      fetchTrends(asked, sku),
      fetchStock(),
      fetchKpis(asked),
      fetchPartnerPerformance(asked)
    ]);
    // A burst of events starts several loads that can finish in any order: an older one must not overwrite a newer one.
    // A new SKU also starts a new load, so past this line the SKU is still the one this load asked for
    if (thisLoad !== latestLoad) return;
    if (trendsResult.status === 'fulfilled') {
      trends = trendsResult.value;
      loadedSku = sku;
    }
    if (stockResult.status === 'fulfilled') stock = stockResult.value;
    if (kpisResult.status === 'fulfilled') kpis = kpisResult.value;
    if (performanceResult.status === 'fulfilled') {
      performance = performanceResult.value;
      performancePeriod = asked;
    }
  }

  onMount(() => {
    load();
    // A new order, delivery, issue or stock level changes the numbers, so everything updates without a page reload
    return subscribeToOrders(load);
  });
</script>

<h1>Insights</h1>
<!-- The period on top, as everything below is about it; then the KPI cards, as in the prototype -->
<PeriodPicker bind:from={period.from} bind:to={period.to} onchange={load} />
{#if problem}
  <p role="alert" class="mb-4 font-semibold text-magenta">{problem}</p>
{/if}
<KpiOverview {kpis} />
<!-- Two columns from lg, as in the prototype -->
<div class="grid items-start gap-6 lg:grid-cols-2">
  <WeeklyChart
    title="Orders per week"
    weeks={trends.map((week) => ({ week_start_date: week.week_start_date, value: week.order_count }))}
  />
  <!-- min-w-0 and max-w-full: a long product name must not make the select, and so the page, wider than a narrow window -->
  <div class="min-w-0">
    <label class="mb-4 inline-block max-w-full font-semibold">
      SKU
      <select
        class="ml-2 max-w-full border-2 border-ink bg-white px-2 py-1 font-normal"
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
  <!-- Under the charts, as in the wireframe. Only once it is loaded: a table without companies says nothing -->
  {#if performance.length}
    <PartnerPerformanceTable {performance} period={performancePeriod} />
  {/if}
</div>
