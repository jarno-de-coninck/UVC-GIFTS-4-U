<script lang="ts">
  import type { SeasonalThreshold } from '#lib/types/inventory.js';

  interface Props {
    thresholds: SeasonalThreshold[];
    onDelete: (thresholdId: string) => void | Promise<void>;
    deletingId?: string | null;
  }

  let { thresholds, onDelete, deletingId = null }: Props = $props();
</script>

<div class="overflow-x-auto border-2 border-ink bg-white shadow-[4px_4px_0_var(--color-ink)]">
  <table class="w-full border-collapse text-left text-[15px]">
    <thead>
      <tr class="bg-ink text-xs tracking-wider text-white uppercase">
        <th class="px-3.5 py-2.5 font-semibold">SKU</th>
        <th class="px-3.5 py-2.5 font-semibold">Label</th>
        <th class="px-3.5 py-2.5 text-right font-semibold">Min stock</th>
        <th class="px-3.5 py-2.5 text-right font-semibold">Batch size</th>
        <th class="px-3.5 py-2.5 font-semibold">Period</th>
        <th class="px-3.5 py-2.5 text-right font-semibold">Actions</th>
      </tr>
    </thead>
    <tbody>
      {#if thresholds.length === 0}
        <tr>
          <td colspan="6" class="px-3.5 py-6 text-center text-muted">
            No seasonal thresholds configured yet.
          </td>
        </tr>
      {:else}
        {#each thresholds as threshold (threshold.threshold_id)}
          <tr class="border-t-2 border-ink bg-white">
            <td class="px-3.5 py-2.5 font-mono text-[13px] font-semibold">{threshold.sku}</td>
            <td class="px-3.5 py-2.5 font-semibold">{threshold.label}</td>
            <td class="px-3.5 py-2.5 text-right tabular-nums">{threshold.min_stock_level}</td>
            <td class="px-3.5 py-2.5 text-right tabular-nums">{threshold.batch_size}</td>
            <td class="px-3.5 py-2.5 font-mono text-[13px] text-muted">
              {threshold.start_date} to {threshold.end_date}
            </td>
            <td class="px-3.5 py-2.5 text-right">
              <button
                type="button"
                class="cursor-pointer border-2 border-ink bg-out-bg px-2.5 py-1 text-xs font-semibold uppercase disabled:opacity-50"
                disabled={deletingId === threshold.threshold_id}
                onclick={() => onDelete(threshold.threshold_id)}
              >
                {deletingId === threshold.threshold_id ? 'Removing...' : 'Delete'}
              </button>
            </td>
          </tr>
        {/each}
      {/if}
    </tbody>
  </table>
</div>
