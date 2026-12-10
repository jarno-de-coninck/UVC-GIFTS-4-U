<script lang="ts">
  import ActionDialog from '#lib/components/organisms/ActionDialog.svelte';
  import { requestAction } from '#lib/api.js';
  import { field, label } from '#lib/styles.js';
  import type { StockItem } from '#lib/types.js';

  let { stock }: { stock: StockItem[] } = $props();

  /** The SKU the restock form is open for; undefined while it is closed */
  let restocking: StockItem | undefined = $state();
  let quantity = $state(1);
  /** "Extra restock sent for …" after a request, shown under the list */
  let status = $state('');

  /** Opens the restock form for one SKU, starting at a quantity of 1. */
  function openForm(item: StockItem) {
    restocking = item;
    quantity = 1;
    status = '';
  }

  /** Closes the form and says the request was sent. Takes the SKU, because closing the form clears `restocking`. */
  function restockSent(sku: string) {
    restocking = undefined;
    status = `Extra restock sent for ${sku}`;
  }
</script>

<!-- The "Warehouse stock" card in the sidebar of the overview, as in the prototype -->
<section class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 class="mb-2 font-display text-[19px] leading-tight">Warehouse stock</h2>
  {#each stock as item (item.sku)}
    <div class="mb-2.5 flex items-start justify-between gap-3">
      <div>
        <div>{item.product_name}</div>
        <div class="text-sm opacity-70">{item.sku}</div>
      </div>
      <div class="flex items-center gap-3">
        <span class="text-sm opacity-70">{item.current_stock}</span>
        <!-- A small version of the prototype's secondary button, so it fits in the row -->
        <button
          class="border-2 border-ink bg-page px-2 py-1 text-sm font-semibold shadow-[2px_2px_0_var(--color-ink)]"
          aria-label="Extra restock {item.sku}"
          onclick={() => openForm(item)}
        >
          Extra restock
        </button>
      </div>
    </div>
  {:else}
    <p class="text-sm opacity-70">No stock levels received yet</p>
  {/each}
  {#if status}
    <p role="status" class="mt-3 font-semibold">{status}</p>
  {/if}
</section>

{#if restocking}
  {@const item = restocking}
  <ActionDialog
    title="Extra restock?"
    description="{item.product_name} ({item.sku}). The Warehouse orders it from Hong Kong Novelty Goods through the message broker."
    send={(reason) => requestAction({ action_type: 'EXTRA_RESTOCK', sku: item.sku, quantity, reason })}
    onsent={() => restockSent(item.sku)}
    onclose={() => (restocking = undefined)}
  >
    <label class={label}>
      Quantity
      <input class={field} type="number" min="1" required bind:value={quantity} />
    </label>
  </ActionDialog>
{/if}
