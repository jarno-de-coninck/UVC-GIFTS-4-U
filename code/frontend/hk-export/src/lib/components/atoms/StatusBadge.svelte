<script lang="ts">
  import { STATUS, type RestockOrderStatus } from '#lib/status.js';

  /** Shows a restock order status as a readable label. */
  let { status }: { status: RestockOrderStatus } = $props();
</script>

<span class="inline-flex items-center border-2 border-ink px-2 py-0.5 text-sm font-semibold whitespace-nowrap">
  {STATUS[status].label}
</span>
