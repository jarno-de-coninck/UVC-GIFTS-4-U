<script lang="ts">
  import ActionDialog from '#lib/components/organisms/ActionDialog.svelte';
  import { requestAction } from '#lib/api.js';
  import { button, field, label } from '#lib/styles.js';
  import type { TrackedOrder } from '#lib/types.js';

  let { order }: { order: TrackedOrder } = $props();

  let formOpen = $state(false);
  let orderItemId = $state('');
  let quantity = $state(1);
  /** "Request sent" after a request, shown under the buttons */
  let status = $state('');
  /** How many the customer ordered of the chosen item: a reprint can't be for more */
  let orderedQuantity = $derived(order.items.find((item) => item.order_item_id === orderItemId)?.quantity ?? 1);

  /** Opens the reprint form, empty and with the first item chosen. */
  function openForm() {
    orderItemId = order.items[0].order_item_id;
    quantity = 1;
    status = '';
    formOpen = true;
  }
</script>

<!-- The "Actions" card of the order detail page, as in the prototype -->
<section class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 class="mb-2 font-display text-[19px] leading-tight">Actions</h2>
  <!-- An order without items has nothing to reprint -->
  <button class="{button} bg-page" disabled={order.items.length === 0} onclick={openForm}>Request reprint</button>
  {#if status}
    <p role="status" class="mt-3 font-semibold">{status}</p>
  {/if}
</section>

{#if formOpen}
  <ActionDialog
    title="Request reprint?"
    description="Order {order.order_number}. The request goes to the partner through the message broker."
    send={(reason) =>
      requestAction({ action_type: 'REPRINT', order_id: order.order_id, order_item_id: orderItemId, quantity, reason })}
    onsent={() => {
      formOpen = false;
      status = 'Request sent';
    }}
    onclose={() => (formOpen = false)}
  >
    <label class={label}>
      Item
      <select class={field} bind:value={orderItemId}>
        {#each order.items as item (item.order_item_id)}
          <option value={item.order_item_id}>{item.sku} × {item.quantity}</option>
        {/each}
      </select>
    </label>
    <label class={label}>
      Quantity
      <input class={field} type="number" min="1" max={orderedQuantity} required bind:value={quantity} />
    </label>
  </ActionDialog>
{/if}
