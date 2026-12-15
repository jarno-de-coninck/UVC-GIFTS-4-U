<script lang="ts">
  import KpiCard from '../molecules/KpiCard.svelte';
  import type { Kpi } from '#lib/types.js';

  /** The KPI cards of the Insights page (US-CT-35), one per KPI of GET /kpis. */
  let { kpis }: { kpis: Kpi[] } = $props();

  /** The name and the unit of every KPI, as in the prototype. */
  const KPIS: Record<Kpi['name'], { label: string; unit: string }> = {
    ON_TIME_PERCENTAGE: { label: 'On-time delivery', unit: '%' },
    // "now": the caption above says "Last 12 weeks", but this one counts the issues open today
    OPEN_EXCEPTIONS: { label: 'Open issues now', unit: '' },
    AVERAGE_LEAD_TIME_DAYS: { label: 'Average lead time', unit: ' days' }
  };
</script>

<div class="mb-6 grid gap-6 md:grid-cols-3">
  <!-- Only the KPIs this frontend knows: a newer backend may already send more -->
  {#each kpis.filter((kpi) => Object.hasOwn(KPIS, kpi.name)) as kpi (kpi.name)}
    <!-- No data shows "-", not 0 or an error (US-CT-35 AC4) -->
    <KpiCard label={KPIS[kpi.name].label} value={kpi.value === null ? '-' : `${kpi.value}${KPIS[kpi.name].unit}`} status={kpi.status} />
  {/each}
</div>
