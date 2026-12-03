<script lang="ts">
  import type { StockStatus } from '#lib/types/inventory.js';

  interface Props {
    status: StockStatus;
  }

  let { status }: Props = $props();

  const labels: Record<StockStatus, string> = {
    ok: 'In stock',
    low: 'Low stock',
    out: 'Out of stock'
  };
</script>

<span class="badge badge-{status}">{labels[status]}</span>

<style>
  .badge {
    display: inline-block;
    padding: 2px 10px;
    border: 2px solid var(--ink);
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    white-space: nowrap;
  }

  .badge-ok {
    background: var(--ok-bg);
    color: var(--ok-ink);
  }

  .badge-low {
    background: var(--yellow);
    color: var(--ink);
  }

  .badge-out {
    background: var(--magenta);
    color: #fff;
  }
</style>
