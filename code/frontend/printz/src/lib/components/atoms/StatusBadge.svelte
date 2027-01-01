<script lang="ts">
  import { STATUS, type PrintJobStatus } from '#lib/status.js';

  /** Shows a print job status as a readable label. */
  let { status }: { status: PrintJobStatus } = $props();
</script>

<span class="inline-flex items-center border-2 border-ink px-2 py-0.5 text-sm font-semibold whitespace-nowrap">
  {STATUS[status].label}
</span>
