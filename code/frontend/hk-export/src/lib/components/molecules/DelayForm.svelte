<script lang="ts">
  import { RefusedError } from '#lib/errors.js';
  import { addDays, daysBetween, formatDate, toDateInputValue } from '#lib/format.js';
  import type { RestockOrder } from '#lib/types.js';

  /**
   * The Dispatch delay form of one restock order (US-HK-07 AC1 and AC3): a reason and a new expected
   * delivery date, sent as the number of days later. A date that is not later is refused here, before
   * anything is sent.
   */
  let {
    order,
    send,
    onclose
  }: {
    order: RestockOrder;
    /** Saves the delay; throws when the API refuses it or cannot be reached */
    send: (reason: string, delayDays: number) => Promise<void>;
    /** Called after the delay was saved, or when the user cancels */
    onclose: () => void;
  } = $props();

  /** Unique per form, so the form is named by its own heading */
  const titleId = $props.id();

  let reason = $state('');
  // Starts at the current expected date, so the user picks a date relative to it. Only the start:
  // after that the date is the user's, so a live update must not overwrite it
  // svelte-ignore state_referenced_locally
  let newDate = $state(toDateInputValue(order.expected_delivery_date));
  /** The first date the picker offers; follows a live update of the order */
  const earliestDate = $derived(addDays(toDateInputValue(order.expected_delivery_date), 1));
  /** Why the last save was refused, shown above the buttons */
  let error = $state('');
  /** True while the request is on its way, so a double click doesn't save it twice */
  let sending = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    // Also catches a reason of only spaces, which the API refuses
    if (!reason.trim()) {
      error = 'Enter a reason.';
      return;
    }
    // Uses the order as it is now: a live update may have moved its date since the form opened
    const delayDays = daysBetween(toDateInputValue(order.expected_delivery_date), newDate);
    // NaN when the date field is empty, so this also catches a missing date
    if (!(delayDays >= 1)) {
      error = `Choose a date after ${formatDate(order.expected_delivery_date)}: a delay can only move the delivery later.`;
      return;
    }
    error = '';
    sending = true;
    try {
      await send(reason.trim(), delayDays);
      onclose();
    } catch (err) {
      error = err instanceof RefusedError ? err.message : 'The delay could not be saved. Check that the HK Export API is running and try again.';
    } finally {
      sending = false;
    }
  }

  /** Moves the focus to the first field when the form opens, so a keyboard user starts there. */
  function focusFirstField(form: HTMLFormElement) {
    form.querySelector<HTMLElement>('input')?.focus();
  }
</script>

<!-- novalidate: the checks in submit() show their own, clearer messages instead of the browser's (US-HK-07 AC3) -->
<form
  novalidate
  aria-labelledby={titleId}
  class="mb-4 max-w-[440px] border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]"
  onsubmit={submit}
  use:focusFirstField
>
  <h2 id={titleId} class="font-display text-[19px] leading-tight">Dispatch delay for {order.sku}</h2>
  <p class="mb-3 text-muted">Now expected on {formatDate(order.expected_delivery_date)}.</p>
  <label class="mb-3 block font-semibold">
    Reason
    <input type="text" class="mt-1 block w-full border-2 border-ink p-2 font-normal" required bind:value={reason} />
  </label>
  <label class="mb-3 block font-semibold">
    New expected delivery date
    <!-- min greys out the dates that would be refused, so they can't be picked -->
    <input type="date" class="mt-1 block w-full border-2 border-ink p-2 font-normal" required min={earliestDate} bind:value={newDate} />
  </label>
  {#if error}
    <p role="alert" class="mb-3 font-semibold">{error}</p>
  {/if}
  <div class="flex gap-2">
    <button
      type="submit"
      class="border-2 border-ink bg-yellow px-3 py-1 font-semibold disabled:cursor-not-allowed disabled:opacity-60"
      disabled={sending}
    >
      {sending ? 'Saving...' : 'Save delay'}
    </button>
    <button type="button" class="border-2 border-ink bg-white px-3 py-1 font-semibold" onclick={onclose}>Cancel</button>
  </div>
</form>
