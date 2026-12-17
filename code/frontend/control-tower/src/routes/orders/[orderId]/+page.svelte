<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import StatusBadge from '#lib/components/molecules/StatusBadge.svelte';
  import CustomerTypeBadge from '#lib/components/molecules/CustomerTypeBadge.svelte';
  import Timeline from '#lib/components/organisms/Timeline.svelte';
  import ActionsCard from '#lib/components/organisms/ActionsCard.svelte';
  import IssuesCard from '#lib/components/organisms/IssuesCard.svelte';
  import ReturnCard from '#lib/components/organisms/ReturnCard.svelte';
  import PriorityDialog from '#lib/components/organisms/PriorityDialog.svelte';
  import NotesCard from '#lib/components/organisms/NotesCard.svelte';
  import { fetchOrder, fetchOrderEvents, subscribeToOrders } from '#lib/api.js';
  import { button } from '#lib/styles.js';
  import type { OrderEvent, TrackedOrder } from '#lib/types.js';

  let { data }: { data: { orderId: string } } = $props();

  /** undefined while it loads, null for an unknown order */
  let order: TrackedOrder | null | undefined = $state();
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

  /** Only an open order can change its priority: the partners are done with a delivered one (US-CT-16 AC1) */
  let delivered = $derived(order?.current_status === 'DELIVERED');
  /** Unique per page, so the disabled button is described by its own hint */
  const priorityHintId = $props.id();

  /** Shows the order with its new priority right away, closes the dialog and says it was saved. */
  function prioritySaved(saved: TrackedOrder) {
    order = saved;
    // A load that started before the save would show the old priority; this newer one wins
    load();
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
{#if order === null}
  <!-- A heading, so the page still says what it is about (US-CT-21 AC7) -->
  <h1>Order not found</h1>
{:else if order}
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
      <button
        class="{button} bg-page"
        disabled={delivered}
        aria-describedby={delivered ? priorityHintId : undefined}
        onclick={openPriorityDialog}
      >
        Change priority
      </button>
      {#if delivered}
        <!-- Says why the button is disabled, so it doesn't look broken -->
        <p id={priorityHintId} class="mt-1 text-sm">Only possible for an open order.</p>
      {/if}
      {#if priorityStatus}
        <p role="status" class="mt-2 font-semibold">{priorityStatus}</p>
      {/if}
    </div>
  </div>
  <!-- Same layout as the overview: the timeline, with the Actions card in the sidebar -->
  <div class="mt-6 grid items-start gap-6 lg:grid-cols-[2fr_1fr] xl:grid-cols-[1fr_380px]">
    <Timeline {events} />
    <div class="flex flex-col gap-6">
      <!-- The issues first: they are what the actions below solve -->
      {#if order.open_exceptions.length}
        <IssuesCard exceptions={order.open_exceptions} />
      {/if}
      <!-- The return above the actions: what was agreed decides which action is next, such as a reprint -->
      {#if order.latest_return}
        <ReturnCard orderReturn={order.latest_return} />
      {/if}
      <ActionsCard {order} />
      <!-- Last: the employee's own notes, after what the partners reported and what can be done about it -->
      <NotesCard orderId={order.order_id} notes={order.notes} />
    </div>
  </div>
  {#if changingPriority}
    <PriorityDialog {order} onsaved={prioritySaved} onclose={() => (changingPriority = false)} />
  {/if}
{/if}
