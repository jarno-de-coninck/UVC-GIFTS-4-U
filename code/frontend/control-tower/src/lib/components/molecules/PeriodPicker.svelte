<script lang="ts">
  import DateField from './DateField.svelte';

  /**
   * The first and last day of a period (US-CT-34 AC3), as YYYY-MM-DD. The page binds to both.
   * `onchange` runs after the employee changed one of them.
   */
  let { from = $bindable(), to = $bindable(), onchange }: { from: string; to: string; onchange?: () => void } = $props();
</script>

<!-- max and min keep the calendars from offering a start after the end -->
<div class="mb-4 flex flex-wrap gap-4">
  <DateField label="From" bind:value={from} max={to} {onchange} />
  <DateField label="To" bind:value={to} min={from} {onchange} />
</div>
