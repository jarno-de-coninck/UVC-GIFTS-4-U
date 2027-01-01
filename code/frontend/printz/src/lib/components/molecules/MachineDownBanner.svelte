<script lang="ts">
  import { formatDate, formatTime } from '#lib/format.js';
  import type { BrokenDownMachine } from '#lib/types.js';

  /**
   * Shows that the printer is broken down, with a button to confirm the repair (US-PZ-09 AC3). Until then no job can
   * start or finish printing.
   */
  let {
    machine,
    repairing,
    onrepair
  }: {
    machine: BrokenDownMachine;
    /** True while the repair is on its way, so a double click doesn't send it twice */
    repairing: boolean;
    onrepair: () => void;
  } = $props();

  /** Unique per banner, so the section is named by its own heading */
  const titleId = $props.id();

  const expectedRepair = $derived(new Date(machine.expected_repair_at));
</script>

<section aria-labelledby={titleId} class="mb-4 border-2 border-ink bg-yellow p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 id={titleId} class="font-display text-[19px] leading-tight">The printer is broken down</h2>
  <p class="mb-3">
    {machine.reason}. Repair expected on {formatDate(machine.expected_repair_at)} at {formatTime(expectedRepair)}. Jobs
    cannot start or finish printing until the repair is confirmed.
  </p>
  <button
    type="button"
    class="border-2 border-ink bg-white px-3 py-1 font-semibold disabled:cursor-not-allowed disabled:opacity-60"
    disabled={repairing}
    onclick={onrepair}
  >
    {repairing ? 'Confirming...' : 'Confirm repair'}
  </button>
</section>
