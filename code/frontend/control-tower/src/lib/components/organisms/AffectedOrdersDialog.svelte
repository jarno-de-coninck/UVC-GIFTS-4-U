<script lang="ts">
  import { onDestroy } from 'svelte';
  import OrdersTable from './OrdersTable.svelte';
  import { fetchAffectedOrders } from '#lib/api.js';
  import { button } from '#lib/styles.js';

  let {
    sku,
    onclose
  }: {
    /** The short SKU whose waiting orders are shown */
    sku: string;
    /** Called when the employee closes the dialog */
    onclose: () => void;
  } = $props();

  /** Unique per dialog, so the dialog is named by its own title */
  const titleId = $props.id();

  /** Closes the dialog on Escape, as a dialog does. */
  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') onclose();
  }

  /** Moves the focus to the close button when the dialog opens, so a keyboard user is inside the dialog. */
  const focus = (element: HTMLElement) => element.focus();

  // Gives the focus back to the SKU that opened the dialog, so a keyboard user continues where they were
  const opener = document.activeElement;
  onDestroy(() => {
    if (opener instanceof HTMLElement) opener.focus();
  });
</script>

<svelte:window onkeydown={closeOnEscape} />

<!-- The modal of the prototype, wider than the action dialogs because it holds the orders table -->
<div class="fixed inset-0 z-20 grid place-items-center bg-ink/60 p-4">
  <div
    role="dialog"
    aria-modal="true"
    aria-labelledby={titleId}
    class="max-h-full w-full max-w-5xl overflow-auto border-2 border-ink bg-white p-4 shadow-[8px_8px_0_var(--color-ink)]"
  >
    <h2 id={titleId} class="mb-3 font-display text-[19px] leading-tight">Open orders affected by {sku}</h2>
    <!-- Loaded when the dialog opens, so the list is never older than the click -->
    {#await fetchAffectedOrders(sku)}
      <p class="mb-3">Loading orders…</p>
    {:then orders}
      <div class="mb-3 overflow-x-auto">
        <OrdersTable {orders} />
      </div>
    {:catch}
      <p role="alert" class="mb-3 font-semibold text-magenta">The affected orders could not be loaded. Try again.</p>
    {/await}
    <button type="button" class="{button} bg-page" onclick={onclose} use:focus>Close</button>
  </div>
</div>
