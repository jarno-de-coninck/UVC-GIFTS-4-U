<script lang="ts">
  import { fromDayMonthYear, toDayMonthYear } from '#lib/period.js';

  /**
   * A day the employee types as DD-MM-YYYY or picks in a calendar. A native date field can't do this alone:
   * it writes the date in the format of the computer's language, such as 12/15/2025.
   *
   * `value` is YYYY-MM-DD, or '' when the typed text is not a real date. `onchange` runs after the employee changed it.
   */
  let {
    label,
    value = $bindable(),
    min,
    max,
    onchange
  }: { label: string; value: string; min?: string; max?: string; onchange?: () => void } = $props();

  let calendar: HTMLInputElement;

  /** What is in the text field. A typo stays, so the employee can fix it, while `value` becomes '' */
  let text = $state('');
  // Shows the date when it is a real one: at the start, after typing it, and when it is picked in the calendar
  $effect.pre(() => {
    if (value) text = toDayMonthYear(value);
  });
</script>

<span class="inline-flex items-center gap-1">
  <label class="font-semibold">
    {label}
    <input
      class="ml-2 w-32 border-2 border-ink bg-white px-2 py-1 font-normal"
      placeholder="DD-MM-YYYY"
      value={text}
      onchange={(event) => {
        text = event.currentTarget.value;
        value = fromDayMonthYear(text);
        onchange?.();
      }}
    />
  </label>
  <!-- relative, so the browser opens the calendar of the hidden date field at the button -->
  <span class="relative">
    <button
      type="button"
      class="border-2 border-ink bg-white p-1.5"
      aria-label="{label}: open the calendar"
      onclick={() => calendar.showPicker()}
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <rect x="1" y="3" width="14" height="12" />
        <path d="M1 7h14M5 1v4M11 1v4" />
      </svg>
    </button>
    <!-- Only for its calendar: the text field above is what the employee and a screen reader use -->
    <input type="date" class="sr-only" tabindex="-1" aria-hidden="true" bind:this={calendar} bind:value {min} {max} {onchange} />
  </span>
</span>
