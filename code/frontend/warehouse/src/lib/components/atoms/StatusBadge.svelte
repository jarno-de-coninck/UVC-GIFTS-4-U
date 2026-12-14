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

  const styles: Record<StockStatus, string> = {
    ok: 'bg-ok-bg text-ok-ink',
    low: 'bg-yellow text-ink',
    out: 'bg-magenta text-white'
  };
</script>

<span
  class="badge inline-block border-2 border-ink px-2.5 py-0.5 text-xs font-semibold tracking-wide uppercase whitespace-nowrap {styles[status]}"
>
  {labels[status]}
</span>
