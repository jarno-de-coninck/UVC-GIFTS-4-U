<script lang="ts">
  import { untrack } from 'svelte';
  import { setPriority } from '#lib/api.js';
  import { ConflictError } from '#lib/errors.js';
  import { button } from '#lib/styles.js';
  import type { TrackedOrder } from '#lib/types.js';

  let {
    order,
    onsaved,
    onclose
  }: {
    /** The order whose priority changes */
    order: TrackedOrder;
    /** Called with the order and its new priority after the API saved it */
    onsaved: (order: TrackedOrder) => void;
    /** Called when the employee cancels */
    onclose: () => void;
  } = $props();

  /** Unique per dialog, so the dialog is named by its own title */
  const titleId = $props.id();

  /** The chosen priority. Starts at the current one and then follows the employee, not later changes of the order */
  let isPriority = $state(untrack(() => order.is_priority));
  /** Why the last save failed, shown above the buttons */
  let error = $state('');
  /** True while the change is on its way, so a double click doesn't send it twice */
  let saving = $state(false);

  /** Saves the priority; the dialog stays open when it fails, with why it failed. */
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    saving = true;
    try {
      onsaved(await setPriority(order.order_id, isPriority));
    } catch (err) {
      // A conflict won't go away by trying again, so the employee reads why
      error = err instanceof ConflictError ? err.message : 'The priority could not be saved. Try again.';
    } finally {
      saving = false;
    }
  }

  /** Closes the dialog on Escape, as a dialog does. */
  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') onclose();
  }

  /** Moves the focus to the chosen option when the dialog opens, so a keyboard user starts there. */
  function focusChosenOption(form: HTMLFormElement) {
    form.querySelector<HTMLElement>('input:checked')?.focus();
  }
</script>

<svelte:window onkeydown={closeOnEscape} />

<!-- The "Change priority" modal of the prototype: a dark overlay with the card in the middle -->
<div class="fixed inset-0 z-20 grid place-items-center bg-ink/60 p-4">
  <div
    role="dialog"
    aria-modal="true"
    aria-labelledby={titleId}
    class="w-full max-w-[440px] border-2 border-ink bg-white p-4 shadow-[8px_8px_0_var(--color-ink)]"
  >
    <form onsubmit={submit} use:focusChosenOption>
      <h2 id={titleId} class="mb-2 font-display text-[19px] leading-tight">Change priority</h2>
      <p class="mb-3">Order {order.order_number}. The Warehouse and PRINTZ hear about the change through the message broker.</p>
      <!-- Two options, because the contract only knows priority or not (is_priority) -->
      <fieldset class="mb-3">
        <legend class="sr-only">Priority</legend>
        <label class="mb-2 flex items-center gap-2 font-semibold">
          <input type="radio" name="priority" value={false} bind:group={isPriority} />
          Normal
        </label>
        <label class="flex items-center gap-2 font-semibold">
          <input type="radio" name="priority" value={true} bind:group={isPriority} />
          Priority
        </label>
      </fieldset>
      {#if error}
        <p role="alert" class="mb-3 font-semibold text-magenta">{error}</p>
      {/if}
      <button type="submit" class="{button} bg-yellow" disabled={saving}>Save</button>
      <button type="button" class="{button} mt-3 bg-page" onclick={onclose}>Cancel</button>
    </form>
  </div>
</div>
