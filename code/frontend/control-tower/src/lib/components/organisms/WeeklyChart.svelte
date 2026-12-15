<script lang="ts">
  import { formatDate, formatDay } from '#lib/format.js';

  /** One bar: a week and its number, for example the orders of that week. Null when the number is not known, such as a stock level before the first one. */
  type Week = { week_start_date: string; value: number | null };

  let { title, weeks }: { title: string; weeks: Week[] } = $props();

  /** Height of the highest bar, in pixels. */
  const CHART_HEIGHT = 140;

  /** The highest week fills the chart. At least 1, so a period without orders doesn't divide by 0. */
  const max = $derived(Math.max(1, ...weeks.map((week) => week.value ?? 0)));
</script>

<!-- A bar chart in plain HTML, as the .ch chart of the prototype: one blue bar per week, with its number on top -->
<figure class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <figcaption class="mb-3 font-display text-[19px] leading-tight">{title}</figcaption>
  <ol class="flex items-end gap-1.5">
    {#each weeks as week (week.week_start_date)}
      <!-- The label is what a screen reader says; the number and date below are for the eye -->
      <li class="flex flex-1 flex-col items-center" aria-label="Week of {formatDate(week.week_start_date)}: {week.value ?? 'unknown'}">
        <span class="text-[10px]" aria-hidden="true">{week.value ?? '–'}</span>
        <div class="w-full border-2 border-ink bg-blue" style:height="{((week.value ?? 0) / max) * CHART_HEIGHT}px"></div>
        <span class="mt-1 text-[10px] whitespace-nowrap opacity-70" aria-hidden="true">{formatDay(week.week_start_date)}</span>
      </li>
    {/each}
  </ol>
</figure>
