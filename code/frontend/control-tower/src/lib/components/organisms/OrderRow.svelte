<script lang="ts">
  import { resolve } from '$app/paths';
  import Badge from '../atoms/Badge.svelte';
  import StatusBadge from '../molecules/StatusBadge.svelte';
  import { formatDate, formatDateTime } from '#lib/format.js';
  import { PARTNER_NAMES } from '#lib/partners.js';
  import type { TrackedOrder } from '#lib/types.js';

  let { order }: { order: TrackedOrder } = $props();
</script>

<tr>
  <td class="border-b border-gray-300 p-2">
    <a class="underline" href={resolve('/orders/[orderId]', { orderId: order.order_id })}>{order.order_number}</a>
  </td>
  <td class="border-b border-gray-300 p-2"><Badge label={order.customer_type} /></td>
  <!-- An order can have several products -->
  <td class="border-b border-gray-300 p-2">{order.skus.join(', ')}</td>
  <td class="border-b border-gray-300 p-2"><StatusBadge status={order.current_status} /></td>
  <td class="border-b border-gray-300 p-2 whitespace-nowrap">{formatDate(order.promised_delivery_date)}</td>
  <td class="border-b border-gray-300 p-2 whitespace-nowrap">{formatDateTime(order.last_updated_at)}</td>
  <td class="border-b border-gray-300 p-2">{order.responsible_partner ? PARTNER_NAMES[order.responsible_partner] : '–'}</td>
</tr>
