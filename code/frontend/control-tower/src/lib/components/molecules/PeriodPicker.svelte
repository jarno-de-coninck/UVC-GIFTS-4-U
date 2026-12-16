<script lang="ts">
  /**
   * The first and last day of a period (US-CT-34 AC3), as YYYY-MM-DD. The page binds to both.
   * `onchange` runs after the employee changed one of them.
   */
  let { from = $bindable(), to = $bindable(), onchange }: { from: string; to: string; onchange?: () => void } = $props();
</script>

<!-- max and min keep the calendars from offering a start after the end -->
<div class="mb-4 flex flex-wrap gap-4">
  <label class="font-semibold">
    From
    <input type="date" class="ml-2 border-2 border-ink bg-white px-2 py-1 font-normal" bind:value={from} max={to} {onchange} />
  </label>
  <label class="font-semibold">
    To
    <input type="date" class="ml-2 border-2 border-ink bg-white px-2 py-1 font-normal" bind:value={to} min={from} {onchange} />
  </label>
</div>
