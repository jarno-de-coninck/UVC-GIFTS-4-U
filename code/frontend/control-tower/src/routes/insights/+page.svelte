<script lang="ts">
  import { onMount } from 'svelte';
  import WeeklyChart from '#lib/components/organisms/WeeklyChart.svelte';
  import KpiOverview from '#lib/components/organisms/KpiOverview.svelte';
  import { fetchKpis, fetchTrends, subscribeToOrders } from '#lib/api.js';
  import type { Kpi, StockTrend } from '#lib/types.js';

  let trends: StockTrend[] = $state([]);
  let kpis: Kpi[] = $state([]);

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  /** Loads the trends and the KPIs. When one fails, it keeps what it showed. */
  async function load() {
    const thisLoad = ++latestLoad;
    const [trendsResult, kpisResult] = await Promise.allSettled([fetchTrends(), fetchKpis()]);
    // A burst of events starts several loads that can finish in any order: an older one must not overwrite a newer one
    if (thisLoad !== latestLoad) return;
    if (trendsResult.status === 'fulfilled') trends = trendsResult.value;
    if (kpisResult.status === 'fulfilled') kpis = kpisResult.value;
  }

  onMount(() => {
    load();
    // A new order or delivery changes the numbers, so the charts and KPIs update without a page reload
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
</div>
