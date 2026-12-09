<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import StatusBadge from '#lib/components/molecules/StatusBadge.svelte';
  import Timeline from '#lib/components/organisms/Timeline.svelte';
  import { fetchOrder, fetchOrderEvents } from '#lib/api.js';
  import type { OrderEvent, TrackedOrder } from '#lib/types.js';

  let { data }: { data: { orderId: string } } = $props();

  let order: TrackedOrder | undefined = $state();
  let events: OrderEvent[] = $state([]);

  onMount(async () => {
    // allSettled: when the timeline fails to load, the order itself is still shown
    const [orderResult, eventsResult] = await Promise.allSettled([fetchOrder(data.orderId), fetchOrderEvents(data.orderId)]);
    if (orderResult.status === 'fulfilled') order = orderResult.value;
    if (eventsResult.status === 'fulfilled') events = eventsResult.value;
  });
</script>

<p><a class="underline" href={resolve('/')}>← All orders</a></p>
{#if order}
  <h1>{order.order_number}</h1>
  <StatusBadge status={order.current_status} />
  <div class="mt-6 max-w-xl">
    <Timeline {events} />
  </div>
{/if}
