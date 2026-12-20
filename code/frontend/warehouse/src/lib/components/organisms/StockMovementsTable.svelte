<script lang="ts">
  import type { StockMovement } from '#lib/types/inventory.js';

  interface Props {
    movements: StockMovement[];
  }

  let { movements }: Props = $props();

  function formatDelta(delta: number): string {
    return delta > 0 ? `+${delta}` : String(delta);
  }

  function formatTimestamp(iso: string): string {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  }
</script>

<div class="overflow-x-auto border-2 border-ink bg-white shadow-[4px_4px_0_var(--color-ink)]">
  <table class="w-full border-collapse text-left text-[15px]">
    <thead>
      <tr class="bg-ink text-xs tracking-wider text-white uppercase">
        <th class="px-3.5 py-2.5 font-semibold">Date</th>
        <th class="px-3.5 py-2.5 font-semibold">Type</th>
        <th class="px-3.5 py-2.5 text-right font-semibold">Delta</th>
        <th class="px-3.5 py-2.5 font-semibold">Reason</th>
      </tr>
    </thead>
    <tbody>
      {#if movements.length === 0}
        <tr>
          <td colspan="4" class="px-3.5 py-6 text-center text-muted">
            No stock movements recorded for this SKU yet.
          </td>
        </tr>
      {:else}
        {#each movements as movement (movement.movement_id)}
          <tr class="border-t-2 border-ink bg-white">
            <td class="px-3.5 py-2.5 font-mono text-[13px] text-muted">
              {formatTimestamp(movement.created_at)}
            </td>
            <td class="px-3.5 py-2.5 font-mono text-[13px] font-semibold">
              {movement.movement_type}
            </td>
            <td
              class="px-3.5 py-2.5 text-right font-semibold tabular-nums {movement.quantity_delta >= 0
                ? 'text-ink'
                : 'text-muted'}"
            >
              {formatDelta(movement.quantity_delta)}
            </td>
            <td class="px-3.5 py-2.5">{movement.reason}</td>
          </tr>
        {/each}
      {/if}
    </tbody>
  </table>
</div>
