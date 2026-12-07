<script lang="ts">
  import Badge from '../atoms/Badge.svelte';
  import type { TrackedOrder } from '#lib/types.js';

  let { order }: { order: TrackedOrder } = $props();
</script>

<tr>
  <td class="border-b border-gray-300 p-2">{order.order_number}</td>
  <td class="border-b border-gray-300 p-2"><Badge label={order.customer_type} /></td>
  <!-- An order can have several products -->
  <td class="border-b border-gray-300 p-2">{order.skus.join(', ')}</td>
</tr>
