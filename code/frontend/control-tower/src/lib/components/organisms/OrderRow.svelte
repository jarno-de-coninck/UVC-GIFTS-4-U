<script lang="ts">
  import type { TrackedOrder } from '#lib/types.js';

  let { order }: { order: TrackedOrder } = $props();
</script>

<tr>
  <td class="border-b border-gray-300 p-2">{order.order_number}</td>
</tr>
