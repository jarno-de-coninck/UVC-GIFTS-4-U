<script lang="ts">
  import { formatDate, formatDay } from '#lib/format.js';

  /** One bar: a week and its number, for example the orders of that week. Null when the number is not known, such as a stock level before the first one. */
  type Week = { week_start_date: string; value: number | null };

  let { title, weeks }: { title: string; weeks: Week[] } = $props();

  /** Height of the highest bar, in pixels. */
  const CHART_HEIGHT = 140;

  /** The highest week fills the chart. At least 1, so a period without orders doesn't divide by 0. */
  const max = $derived(Math.max(1, ...weeks.map((week) => week.value ?? 0)));

  /** Number of dates that fit under the chart, as with the default 12 weeks. */
  const MAX_DATES = 13;

  /** With a longer period only every Nth week gets a date, and the bars get thin, so the chart never gets wider than its box. */
  const every = $derived(Math.ceil(weeks.length / MAX_DATES));
</script>

<!-- A bar chart in plain HTML, as the .ch chart of the prototype: one blue bar per week, with its number on top.
     min-w-0 and overflow-x-auto: in a narrow window only the chart scrolls sideways, not the whole page with the menu -->
<figure class="min-w-0 overflow-x-auto border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <figcaption class="mb-3 font-display text-[19px] leading-tight">{title}</figcaption>
  <ol class={['flex items-end', every === 1 ? 'gap-1.5' : 'gap-px']}>
    {#each weeks as week, index (week.week_start_date)}
      {@const label = `Week of ${formatDate(week.week_start_date)}: ${week.value ?? 'unknown'}`}
      <!-- The label is what a screen reader says, and the mouse shows it; the number and date below are for the eye.
           min-w-0 only for thin bars: with a date under every bar, a bar stays as wide as its date -->
      <li class={['flex flex-1 flex-col items-center', every > 1 && 'min-w-0']} aria-label={label} title={label}>
        <!-- Only when they fit: in a long period the numbers of thin bars would run into each other -->
        {#if every === 1}
          <span class="text-[10px]" aria-hidden="true">{week.value ?? '–'}</span>
        {/if}
        <div
          class={['w-full border-ink bg-blue', every === 1 ? 'border-2' : 'border']}
          style:height="{((week.value ?? 0) / max) * CHART_HEIGHT}px"
        ></div>
        <!-- invisible keeps its height, so every bar stands on the same line -->
        <span class={['mt-1 text-[10px] whitespace-nowrap opacity-70', index % every !== 0 && 'invisible']} aria-hidden="true">
          {formatDay(week.week_start_date)}
        </span>
      </li>
    {/each}
  </ol>
</figure>
