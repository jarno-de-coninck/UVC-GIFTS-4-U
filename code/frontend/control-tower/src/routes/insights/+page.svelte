<script lang="ts">
  import { onMount } from 'svelte';
  import WeeklyChart from '#lib/components/organisms/WeeklyChart.svelte';
  import { fetchTrends, subscribeToOrders } from '#lib/api.js';
  import type { StockTrend } from '#lib/types.js';

  let trends: StockTrend[] = $state([]);

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  /** Loads the trends. When it fails, the chart keeps what it showed. */
  async function load() {
    const thisLoad = ++latestLoad;
    const [result] = await Promise.allSettled([fetchTrends()]);
    // A burst of events starts several loads that can finish in any order: an older one must not overwrite a newer one
    if (thisLoad === latestLoad && result.status === 'fulfilled') trends = result.value;
  }

  onMount(() => {
    load();
    // A new order changes the count of this week, so the chart updates without a page reload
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
</div>
