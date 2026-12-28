<script lang="ts">
  import { resolve } from '$app/paths';
  import Badge from '../atoms/Badge.svelte';
  import BreakAtHyphens from '../atoms/BreakAtHyphens.svelte';
  import StatusBadge from '../molecules/StatusBadge.svelte';
  import SupplyChain from '../molecules/SupplyChain.svelte';
  import CustomerTypeBadge from '../molecules/CustomerTypeBadge.svelte';
  import ExceptionBadge from '../molecules/ExceptionBadge.svelte';
  import ReturnBadge from '../molecules/ReturnBadge.svelte';
  import { formatDate, formatDateTime } from '#lib/format.js';
  import { PARTNER_NAMES } from '#lib/partners.js';
  import { EXCEPTION_LABELS } from '#lib/exceptions.js';
  import type { TrackedOrder } from '#lib/types.js';

  let { order }: { order: TrackedOrder } = $props();

  // The newest open delay decides the revised date and its reason: open exceptions come oldest first
  const delay = $derived(order.open_exceptions.findLast((exception) => exception.revised_delivery_date));
  // An order that waits for stock can't make the promised delivery time of 5 days (US-CT-19, CT-FR028).
  // Once its stock is reserved it no longer waits, even while the issue is still open
  const shortages = $derived(
    order.current_status === 'ORDER_RECEIVED'
      ? order.open_exceptions.filter((exception) => exception.exception_type === 'OUT_OF_STOCK')
      : []
  );
  // The reason names every SKU that is short, each once: the Warehouse can report the same SKU again (US-CT-19 AC2)
  const shortSkus = $derived([...new Set(shortages.flatMap((exception) => (exception.sku ? [exception.sku] : [])))]);
</script>

<tr>
  <td class="border-b border-gray-300 px-2 py-3">
    <!-- Codes wrap after a hyphen in every browser, so the overview fits a 1366px screen (US-CT-45 AC5) -->
    <a class="underline" href={resolve('/orders/[orderId]', { orderId: order.order_id })}><BreakAtHyphens text={order.order_number} /></a>
  </td>
  <!-- A priority order gets a yellow customer type with a star, so it doesn't rely on colour (US-CT-14) -->
  <td class="border-b border-gray-300 px-2 py-3"><CustomerTypeBadge {order} /></td>
  <!-- An order can have several products -->
  <td class="border-b border-gray-300 px-2 py-3"><BreakAtHyphens text={order.skus.join(', ')} /></td>
  <!-- The exceptions under the status, as in the prototype: the status stays visible too. The return last (US-CT-12) -->
  <td class="border-b border-gray-300 px-2 py-3">
    <div class="flex flex-col items-start gap-1">
      <StatusBadge status={order.current_status} />
      <!-- Where the order is in the whole chain, at a glance (US-CT-07 AC6) -->
      <SupplyChain {order} />
      <!-- Above the issues the partners reported: the employee marked this order themselves (US-CT-25 AC1) -->
      {#if order.is_flagged}<Badge label="Flagged" icon="flag" tone="exception" />{/if}
      {#each order.open_exceptions as exception (exception.exception_id)}
        <ExceptionBadge {exception} />
      {/each}
      {#if order.latest_return}
        <ReturnBadge orderReturn={order.latest_return} />
      {/if}
    </div>
  </td>
  <!-- A revised date and its reason go under the promised date, which stays visible (US-CT-17, US-CT-18) -->
  <td class="border-b border-gray-300 px-2 py-3 whitespace-nowrap">
    {formatDate(order.promised_delivery_date)}
    {#if delay?.revised_delivery_date}
      <div class="text-sm font-semibold text-magenta">Revised: {formatDate(delay.revised_delivery_date)}</div>
      <!-- whitespace-normal: a long reason wraps instead of widening the date column -->
      <div class="text-sm whitespace-normal text-magenta">{EXCEPTION_LABELS[delay.exception_type]}</div>
    {/if}
    {#if shortages.length > 0}
      <div class="mt-1"><Badge label="Not within 5 days" icon="schedule" tone="warning" /></div>
      <!-- The reason under the badge; without a known SKU it still says why -->
      <div class="text-sm whitespace-normal">
        Out of stock{#if shortSkus.length > 0}: <BreakAtHyphens text={shortSkus.join(', ')} />{/if}
      </div>
    {/if}
  </td>
  <td class="border-b border-gray-300 px-2 py-3 whitespace-nowrap">{formatDateTime(order.last_updated_at)}</td>
  <td class="border-b border-gray-300 px-2 py-3">{order.responsible_partner ? PARTNER_NAMES[order.responsible_partner] : '–'}</td>
</tr>
