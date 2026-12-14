<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import StatusBadge from '#lib/components/molecules/StatusBadge.svelte';
  import Timeline from '#lib/components/organisms/Timeline.svelte';
  import ActionsCard from '#lib/components/organisms/ActionsCard.svelte';
  import { fetchOrder, fetchOrderEvents, subscribeToOrders } from '#lib/api.js';
  import type { OrderEvent, TrackedOrder } from '#lib/types.js';

  let { data }: { data: { orderId: string } } = $props();

  /** undefined while it loads, null for an unknown order */
  let order: TrackedOrder | null | undefined = $state();
  let events: OrderEvent[] = $state([]);

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  /** Loads the order and its events side by side. allSettled: when one fails, the other still updates and the failed one keeps what it showed */
  async function load() {
    const thisLoad = ++latestLoad;
    const [orderResult, eventsResult] = await Promise.allSettled([fetchOrder(data.orderId), fetchOrderEvents(data.orderId)]);
    // A burst of events starts several loads that can finish in any order: an older one must not overwrite a newer one
    if (thisLoad !== latestLoad) return;
    if (orderResult.status === 'fulfilled') order = orderResult.value;
    if (eventsResult.status === 'fulfilled') events = eventsResult.value;
  }

  onMount(() => {
    load();
    // The API sends a message after every event, so a new event shows up in the timeline without a page reload
    return subscribeToOrders(load);
  });
</script>

<p><a class="underline" href={resolve('/')}>← All orders</a></p>
{#if order === null}
  <!-- A heading, so the page still says what it is about (US-CT-21 AC7) -->
  <h1>Order not found</h1>
{:else if order}
  <h1>{order.order_number}</h1>
  <StatusBadge status={order.current_status} />
  <!-- Same layout as the overview: the timeline, with the Actions card in the sidebar -->
  <div class="mt-6 grid items-start gap-6 lg:grid-cols-[2fr_1fr] xl:grid-cols-[1fr_380px]">
    <Timeline {events} />
    <ActionsCard {order} />
  </div>
{/if}
