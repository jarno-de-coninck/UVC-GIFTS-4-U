<script lang="ts">
  import { resolve } from '$app/paths';
  import Badge from '../atoms/Badge.svelte';
  import StatusBadge from '../molecules/StatusBadge.svelte';
  import ExceptionBadge from '../molecules/ExceptionBadge.svelte';
  import ReturnBadge from '../molecules/ReturnBadge.svelte';
  import { formatDate, formatDateTime } from '#lib/format.js';
  import { PARTNER_NAMES } from '#lib/partners.js';
  import { EXCEPTION_LABELS } from '#lib/exceptions.js';
  import type { TrackedOrder } from '#lib/types.js';

  let { order }: { order: TrackedOrder } = $props();

  // The newest open delay decides the revised date and its reason: open exceptions come oldest first
  const delay = $derived(order.open_exceptions.findLast((exception) => exception.revised_delivery_date));
  // An order that waits for stock can't make the standard delivery time of 6 days (US-CT-19).
  // Once its stock is reserved it no longer waits, even while the issue is still open
  const outOfStock = $derived(
    order.current_status === 'ORDER_RECEIVED' &&
      order.open_exceptions.some((exception) => exception.exception_type === 'OUT_OF_STOCK')
  );
</script>

<tr>
  <td class="border-b border-gray-300 p-2">
    <a class="underline" href={resolve('/orders/[orderId]', { orderId: order.order_id })}>{order.order_number}</a>
  </td>
  <!-- A priority order gets a yellow customer type with a star, so it doesn't rely on colour (US-CT-14) -->
  <td class="border-b border-gray-300 p-2">
    <Badge
      label={order.customer_type}
      icon={order.is_priority ? 'star' : undefined}
      tone={order.is_priority ? 'warning' : 'default'}
    />
    <!-- The star is hidden from screen readers, so they hear the priority here (US-CT-20) -->
    {#if order.is_priority}<span class="sr-only">Priority order</span>{/if}
  </td>
  <!-- An order can have several products -->
  <td class="border-b border-gray-300 p-2">{order.skus.join(', ')}</td>
  <!-- The exceptions under the status, as in the prototype: the status stays visible too. The return last (US-CT-12) -->
  <td class="border-b border-gray-300 p-2">
    <div class="flex flex-col items-start gap-1">
      <StatusBadge status={order.current_status} />
      {#each order.open_exceptions as exception (exception.exception_id)}
        <ExceptionBadge {exception} />
      {/each}
      {#if order.latest_return}
        <ReturnBadge orderReturn={order.latest_return} />
      {/if}
    </div>
  </td>
  <!-- A revised date and its reason go under the promised date, which stays visible (US-CT-17, US-CT-18) -->
  <td class="border-b border-gray-300 p-2 whitespace-nowrap">
    {formatDate(order.promised_delivery_date)}
    {#if delay?.revised_delivery_date}
      <div class="text-sm font-semibold text-magenta">Revised: {formatDate(delay.revised_delivery_date)}</div>
      <!-- whitespace-normal: a long reason wraps instead of widening the date column -->
      <div class="text-sm whitespace-normal text-magenta">{EXCEPTION_LABELS[delay.exception_type]}</div>
    {/if}
    {#if outOfStock}
      <div class="mt-1"><Badge label="Not within 6 days" icon="schedule" tone="warning" /></div>
    {/if}
  </td>
  <td class="border-b border-gray-300 p-2 whitespace-nowrap">{formatDateTime(order.last_updated_at)}</td>
  <td class="border-b border-gray-300 p-2">{order.responsible_partner ? PARTNER_NAMES[order.responsible_partner] : '–'}</td>
</tr>
