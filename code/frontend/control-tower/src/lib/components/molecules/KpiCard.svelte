<script lang="ts">
  import Badge from '../atoms/Badge.svelte';
  import type { KpiStatus } from '#lib/types.js';

  /**
   * One KPI as a card, as in the prototype: its name, its number and a badge with how it is doing.
   * The badge has a label and an icon, so the status never relies on colour alone.
   */
  let { label, value, status }: { label: string; value: string; status: KpiStatus | null } = $props();

  /** Label, icon and tone per status: a blue check when on target, yellow for a warning, magenta for a problem, as everywhere in the Control Tower. */
  const BADGES = {
    OK: { label: 'On target', icon: 'check_circle', tone: 'good' },
    WARNING: { label: 'Off target', icon: 'warning', tone: 'warning' },
    CRITICAL: { label: 'Far off target', icon: 'error', tone: 'exception' }
  } as const;
</script>

<section class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]" aria-label={label}>
  <h2 class="text-base font-semibold">{label}</h2>
  <p class="my-2 font-display text-[32px] leading-none">{value}</p>
  {#if status}<Badge {...BADGES[status]} />{/if}
</section>
