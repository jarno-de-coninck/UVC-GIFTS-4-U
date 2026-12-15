<script lang="ts">
  import ActionDialog from '#lib/components/organisms/ActionDialog.svelte';
  import { requestAction } from '#lib/api.js';
  import { Cooldown } from '#lib/cooldown.svelte.js';
  import { button, field, label } from '#lib/styles.js';
  import type { TrackedOrder } from '#lib/types.js';

  let { order }: { order: TrackedOrder } = $props();

  /** The action whose form is open; undefined while no form is open */
  let openAction: 'REPRINT' | 'REDELIVERY' | undefined = $state();
  let orderItemId = $state('');
  let quantity = $state(1);
  /** "Request sent" after a request, shown under the buttons */
  let status = $state('');
  /** How many the customer ordered of the chosen item: a reprint can't be for more */
  let orderedQuantity = $derived(order.items.find((item) => item.order_item_id === orderItemId)?.quantity ?? 1);
  /** DHL only has a parcel to deliver again while it is on its way to the customer */
  let canRedeliver = $derived(order.current_status === 'IN_TRANSIT');
  /** Unique per card, so the disabled button is described by its own hint */
  const redeliveryHintId = $props.id();

  /** Opens the reprint form, empty and with the first item chosen. */
  function openReprint() {
    orderItemId = order.items[0].order_item_id;
    quantity = 1;
    status = '';
    openAction = 'REPRINT';
  }

  /** Opens the re-delivery form: it only asks for the reason. */
  function openRedelivery() {
    status = '';
    openAction = 'REDELIVERY';
  }

  /** One per button: only the button that sent a request is disabled, another request is not a double one */
  const cooldowns = { REPRINT: new Cooldown(), REDELIVERY: new Cooldown() };

  /** Closes the form, says the request was sent and disables its button for 5 seconds (US-CT-30 AC5). */
  function sent() {
    // A form is open while its request is sent
    cooldowns[openAction!].start();
    openAction = undefined;
    status = 'Request sent';
  }
</script>

<!-- The "Actions" card of the order detail page, as in the prototype -->
<section class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 class="mb-2 font-display text-[19px] leading-tight">Actions</h2>
  <!-- An order without items has nothing to reprint -->
  <button class="{button} bg-page" disabled={order.items.length === 0 || cooldowns.REPRINT.active} onclick={openReprint}>
    Request reprint
  </button>
  <button
    class="{button} mt-3 bg-page"
    disabled={!canRedeliver || cooldowns.REDELIVERY.active}
    aria-describedby={canRedeliver ? undefined : redeliveryHintId}
    onclick={openRedelivery}
  >
    Request re-delivery
  </button>
  {#if !canRedeliver}
    <!-- Says why the button is disabled, so it doesn't look broken -->
    <p id={redeliveryHintId} class="mt-1 text-sm">Only possible while the parcel is on its way to the customer.</p>
  {/if}
  {#if status}
    <p role="status" class="mt-3 font-semibold">{status}</p>
  {/if}
</section>

{#if openAction === 'REPRINT'}
  <ActionDialog
    title="Request reprint?"
    description="Order {order.order_number}. The request goes to the partner through the message broker."
    send={(reason) =>
      requestAction({ action_type: 'REPRINT', order_id: order.order_id, order_item_id: orderItemId, quantity, reason })}
    onsent={sent}
    onclose={() => (openAction = undefined)}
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
{:else if openAction === 'REDELIVERY'}
  <ActionDialog
    title="Request re-delivery?"
    description="Order {order.order_number}. DHL delivers the parcel to the customer again; the request goes through the message broker."
    send={(reason) => requestAction({ action_type: 'REDELIVERY', order_id: order.order_id, reason })}
    onsent={sent}
    onclose={() => (openAction = undefined)}
  />
{/if}
