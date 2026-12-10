<script lang="ts">
  import { requestAction } from '#lib/api.js';
  import type { TrackedOrder } from '#lib/types.js';

  let { order }: { order: TrackedOrder } = $props();

  /** The prototype's buttons: yellow, or the page colour for the secondary one, with a hard shadow */
  const button =
    'w-full border-2 border-ink px-[18px] py-2.5 font-semibold shadow-[4px_4px_0_var(--color-ink)] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-[2px_2px_0_var(--color-ink)]';
  const field = 'mt-1 block w-full border-2 border-ink bg-page p-2.5 font-normal';

  let formOpen = $state(false);
  let orderItemId = $state('');
  let quantity = $state(1);
  let reason = $state('');
  /** What happened to the last request, shown under the buttons */
  let status = $state('');
  /** True while the request is on its way, so a double click doesn't send two reprints */
  let sending = $state(false);
  /** How many the customer ordered of the chosen item: a reprint can't be for more */
  let orderedQuantity = $derived(order.items.find((item) => item.order_item_id === orderItemId)?.quantity ?? 1);

  /** Opens the reprint form, empty and with the first item chosen. */
  function openForm() {
    orderItemId = order.items[0].order_item_id;
    quantity = 1;
    reason = '';
    status = '';
    formOpen = true;
  }

  /** Sends the reprint request; the form stays open when it fails, so the employee can try again. */
  async function send(event: SubmitEvent) {
    event.preventDefault();
    // `required` accepts a reason of only spaces, which the API refuses
    if (!reason.trim()) {
      status = 'Enter a reason.';
      return;
    }
    sending = true;
    try {
      await requestAction({ action_type: 'REPRINT', order_id: order.order_id, order_item_id: orderItemId, quantity, reason });
      formOpen = false;
      status = 'Request sent';
    } catch {
      status = 'The request could not be sent. Try again.';
    } finally {
      sending = false;
    }
  }

  /** Closes the form on Escape, as a dialog does. */
  function closeOnEscape(event: KeyboardEvent) {
    if (formOpen && event.key === 'Escape') formOpen = false;
  }

  /** Moves the focus into the dialog when it opens, so a keyboard user starts at the first field. */
  function focusOnOpen(node: HTMLElement) {
    node.focus();
  }
</script>

<svelte:window onkeydown={closeOnEscape} />

<!-- The "Actions" card of the order detail page, as in the prototype -->
<section class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 class="mb-2 font-display text-[19px] leading-tight">Actions</h2>
  <!-- An order without items has nothing to reprint -->
  <button class="{button} bg-page" disabled={order.items.length === 0} onclick={openForm}>Request reprint</button>
  {#if status && !formOpen}
    <p role="status" class="mt-3 font-semibold">{status}</p>
  {/if}
</section>

{#if formOpen}
  <div class="fixed inset-0 z-20 grid place-items-center bg-ink/60 p-4">
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reprint-title"
      class="w-full max-w-[440px] border-2 border-ink bg-white p-4 shadow-[8px_8px_0_var(--color-ink)]"
    >
      <form onsubmit={send}>
        <h2 id="reprint-title" class="mb-2 font-display text-[19px] leading-tight">Request reprint?</h2>
        <p class="mb-3">Order {order.order_number}. The request goes to the partner through the message broker.</p>
        <label class="mb-3 block text-sm font-semibold">
          Item
          <select class={field} bind:value={orderItemId} use:focusOnOpen>
            {#each order.items as item (item.order_item_id)}
              <option value={item.order_item_id}>{item.sku} × {item.quantity}</option>
            {/each}
          </select>
        </label>
        <label class="mb-3 block text-sm font-semibold">
          Quantity
          <input class={field} type="number" min="1" max={orderedQuantity} required bind:value={quantity} />
        </label>
        <label class="mb-3 block text-sm font-semibold">
          Reason
          <textarea class={field} rows="3" required bind:value={reason}></textarea>
        </label>
        {#if status}
          <p role="alert" class="mb-3 font-semibold text-magenta">{status}</p>
        {/if}
        <button type="submit" class="{button} bg-yellow" disabled={sending}>Send request</button>
        <button type="button" class="{button} mt-3 bg-page" onclick={() => (formOpen = false)}>Cancel</button>
      </form>
    </div>
  </div>
{/if}
