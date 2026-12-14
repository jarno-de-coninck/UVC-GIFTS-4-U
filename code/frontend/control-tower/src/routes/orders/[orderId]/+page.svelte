<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import StatusBadge from '#lib/components/molecules/StatusBadge.svelte';
  import CustomerTypeBadge from '#lib/components/molecules/CustomerTypeBadge.svelte';
  import Timeline from '#lib/components/organisms/Timeline.svelte';
  import ActionsCard from '#lib/components/organisms/ActionsCard.svelte';
  import PriorityDialog from '#lib/components/organisms/PriorityDialog.svelte';
  import { fetchOrder, fetchOrderEvents, subscribeToOrders } from '#lib/api.js';
  import { button } from '#lib/styles.js';
  import type { OrderEvent, TrackedOrder } from '#lib/types.js';

  let { data }: { data: { orderId: string } } = $props();

  let order: TrackedOrder | undefined = $state();
  let events: OrderEvent[] = $state([]);
  /** True while the "Change priority" dialog is open */
  let changingPriority = $state(false);
  /** "Priority saved" after a change, shown under the button */
  let priorityStatus = $state('');

  /** Opens the "Change priority" dialog and clears the message of an earlier change. */
  function openPriorityDialog() {
    priorityStatus = '';
    changingPriority = true;
  }

  /** Shows the order with its new priority right away, closes the dialog and says it was saved. */
  function prioritySaved(saved: TrackedOrder) {
    order = saved;
    changingPriority = false;
    priorityStatus = 'Priority saved';
  }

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
{#if order}
  <!-- As in the prototype: the order number with its badges, and "Change priority" on the right -->
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div>
      <h1>{order.order_number}</h1>
      <div class="flex flex-wrap items-center gap-2">
        <StatusBadge status={order.current_status} />
        <CustomerTypeBadge {order} />
      </div>
    </div>
    <div class="w-48">
      <button class="{button} bg-page" onclick={openPriorityDialog}>Change priority</button>
      {#if priorityStatus}
        <p role="status" class="mt-2 font-semibold">{priorityStatus}</p>
      {/if}
    </div>
  </div>
  <!-- Same layout as the overview: the timeline, with the Actions card in the sidebar -->
  <div class="mt-6 grid items-start gap-6 lg:grid-cols-[2fr_1fr] xl:grid-cols-[1fr_380px]">
    <Timeline {events} />
    <ActionsCard {order} />
  </div>
  {#if changingPriority}
    <PriorityDialog {order} onsaved={prioritySaved} onclose={() => (changingPriority = false)} />
  {/if}
{/if}
