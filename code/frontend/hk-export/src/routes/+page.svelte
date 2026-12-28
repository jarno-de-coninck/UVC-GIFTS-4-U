<script lang="ts">
  import { onMount } from 'svelte';
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
  import DelayForm from '#lib/components/molecules/DelayForm.svelte';
  import RestockOrderTable from '#lib/components/organisms/RestockOrderTable.svelte';
  import { delayRestockOrder, dispatchRestockOrder, fetchRestockOrders, subscribeToRestockOrders } from '#lib/api/hkApi.js';
  import { RefusedError } from '#lib/errors.js';
  import type { RestockOrder } from '#lib/types.js';

  // null while loading, so the empty state only shows once the API answered with no orders
  let orders: RestockOrder[] | null = $state(null);
  let failed = $state(false);
  /** The restock_order_id that is being dispatched, and why the last dispatch was refused. */
  let dispatching: string | null = $state(null);
  let dispatchError: string | null = $state(null);
  /** The restock_order_id whose delay form is open. */
  let delayingId: string | null = $state(null);
  // Taken from the list, so a live update also updates the order in the form
  const delaying = $derived.by(() => orders?.find((row) => row.restock_order_id === delayingId) ?? null);
  /** The button that opened the delay form, so the focus goes back there when it closes. */
  let delayOpener: HTMLElement | null = null;

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  async function load() {
    const thisLoad = ++latestLoad;
    try {
      const loaded = await fetchRestockOrders();
      // Several changes in a burst start loads that can finish in any order: an older one must not overwrite a newer one
      if (thisLoad !== latestLoad) return;
      orders = loaded;
      failed = false;
      // The table now shows the latest state, so an old refusal would only confuse
      dispatchError = null;
    } catch {
      // A failed reload keeps the last list; the error only shows when there is nothing to show
      if (thisLoad === latestLoad && orders === null) failed = true;
    }
  }

  /** Shows the order the API returned. The live update reloads the list too, but this doesn't wait for it. */
  function replaceOrder(updated: RestockOrder) {
    orders = orders?.map((row) => (row.restock_order_id === updated.restock_order_id ? updated : row)) ?? null;
  }

  /** Sends everything that is still open (US-HK-06 AC3) and shows the new status right away. */
  async function dispatch(order: RestockOrder) {
    dispatching = order.restock_order_id;
    dispatchError = null;
    try {
      replaceOrder(await dispatchRestockOrder(order.restock_order_id, order.quantity_ordered - order.quantity_dispatched));
    } catch (error) {
      dispatchError =
        error instanceof RefusedError
          ? error.message
          : 'The restock order could not be dispatched. Check that the HK Export API is running and try again.';
    } finally {
      dispatching = null;
    }
  }

  function openDelayForm(order: RestockOrder) {
    delayOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    delayingId = order.restock_order_id;
  }

  function closeDelayForm() {
    delayingId = null;
    delayOpener?.focus();
  }

  /**
   * Saves a delay (US-HK-07 AC1) and shows the new expected delivery date right away.
   * Always a time problem for now: choosing the category comes with the list of reasons per category (#450).
   */
  async function saveDelay(restockOrderId: string, reason: string, delayDays: number) {
    replaceOrder(await delayRestockOrder(restockOrderId, { reason, problem_dimension: 'TIME', delay_days: delayDays }));
  }

  onMount(() => {
    load();
    // The API sends a message after every saved change, so the table reloads without a page reload
    return subscribeToRestockOrders(load);
  });
</script>

<PageHeader
  title="Restock orders"
  subtitle="Restock orders from the GIFTS-4-U warehouse, with their status and expected delivery date."
/>

{#if failed}
  <p role="alert" class="border-2 border-ink bg-yellow p-3 font-semibold">
    The restock orders could not be loaded. Check that the HK Export API is running and try again.
  </p>
{:else if orders?.length === 0}
  <p class="text-muted">No restock orders yet. They appear here as soon as the warehouse orders new stock.</p>
{:else if orders}
  {#if dispatchError}
    <p role="alert" class="mb-3 border-2 border-ink bg-yellow p-3 font-semibold">{dispatchError}</p>
  {/if}
  {#if delaying}
    <!-- A new form per order, so a form opened for another order doesn't keep the old reason and date -->
    {#key delaying.restock_order_id}
      <DelayForm
        order={delaying}
        send={(reason, delayDays) => saveDelay(delaying.restock_order_id, reason, delayDays)}
        onclose={closeDelayForm}
      />
    {/key}
  {/if}
  <RestockOrderTable {orders} {dispatching} ondispatch={dispatch} ondelay={openDelayForm} />
{/if}
