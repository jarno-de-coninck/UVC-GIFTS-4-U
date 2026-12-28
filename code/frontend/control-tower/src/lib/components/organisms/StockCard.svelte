<script lang="ts">
  import Badge from '#lib/components/atoms/Badge.svelte';
  import ActionDialog from '#lib/components/organisms/ActionDialog.svelte';
  import AffectedOrdersDialog from '#lib/components/organisms/AffectedOrdersDialog.svelte';
  import { requestAction } from '#lib/api.js';
  import { Cooldown } from '#lib/cooldown.svelte.js';
  import { button, field, label } from '#lib/styles.js';
  import type { StockItem } from '#lib/types.js';

  let { stock }: { stock: StockItem[] } = $props();

  let formOpen = $state(false);
  let sku = $state('');
  let quantity = $state(1);
  /** "Extra restock sent for …" after a request, shown under the button */
  let status = $state('');
  /** The short SKU whose affected orders are open in a dialog, or '' when none is */
  let shortSku = $state('');
  /** Disables "Extra restock" for 5 seconds after a request was sent (US-CT-30 AC5) */
  const cooldown = new Cooldown();

  /** Nothing left to sell. Below 0 too: the Warehouse should never send that, but the stock card must still be right. */
  const isOutOfStock = ({ current_stock }: StockItem) => current_stock <= 0;

  /**
   * How full the stock bar is, in percent, as in the prototype: the reorder point is the middle,
   * so the bar is full at twice the reorder point. Empty without stock; full for stock with a reorder point of 0.
   */
  function barWidth(item: StockItem): number {
    // Also below 0: a negative width is invalid CSS, which the browser would show as a full bar
    if (isOutOfStock(item)) return 0;
    return item.reorder_point === 0 ? 100 : Math.min(100, (item.current_stock / (item.reorder_point * 2)) * 100);
  }

  /** No stock and a reorder point of 0: the Warehouse doesn't restock this SKU, so it is greyed out instead of a problem. */
  const isNotRestocked = (item: StockItem) => isOutOfStock(item) && item.reorder_point === 0;

  /** Below the reorder point or out of stock: orders can be waiting for it, so its SKU opens them. */
  const isShort = (item: StockItem) => item.is_stock_risk || isOutOfStock(item);

  /** Opens the restock form, with the first SKU chosen and a quantity of 1. */
  function openForm() {
    sku = stock[0].sku;
    quantity = 1;
    status = '';
    formOpen = true;
  }
</script>

<!-- The "Warehouse stock" card in the sidebar of the overview, as in the prototype -->
<section class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 class="mb-2 font-display text-[19px] leading-tight">Warehouse stock</h2>
  {#each stock as item (item.sku)}
    <div class={['mb-2.5', isNotRestocked(item) && 'opacity-50']}>
      <div class="flex items-start justify-between gap-3">
        <div>
          <div>{item.product_name}</div>
          {#if isShort(item)}
            <!-- A button, not a link: it opens a dialog on this page -->
            <!-- aria-haspopup: a screen reader says the button opens a dialog -->
            <button type="button" class="text-sm underline" aria-haspopup="dialog" onclick={() => (shortSku = item.sku)}>
              {item.sku}
            </button>
          {:else}
            <div class="text-sm opacity-70">{item.sku}</div>
          {/if}
        </div>
        <div class="flex flex-wrap items-center justify-end gap-2">
          <span class="text-sm opacity-70">{item.current_stock} / {item.reorder_point}</span>
          <!-- Label and icon, so the risk never relies on the colour of the bar alone.
               Out of stock is only a problem when the Warehouse restocks the SKU -->
          {#if isOutOfStock(item)}
            <Badge label="Out of stock" icon="error" tone={isNotRestocked(item) ? 'default' : 'exception'} />
          {:else if item.is_stock_risk}
            <Badge label="Stock risk" icon="warning" tone="warning" />
          {/if}
        </div>
      </div>
      <!-- Hidden from screen readers: the numbers above say the same -->
      <div class="relative mt-1 h-3.5 border-2 border-ink bg-page" aria-hidden="true">
        <!-- Magenta below the reorder point, as the prototype's low stock bar -->
        <div class={['h-full', item.is_stock_risk ? 'bg-magenta' : 'bg-blue']} style:width="{barWidth(item)}%"></div>
        <!-- The reorder point, in the middle of the bar -->
        <div class="absolute -top-1 -bottom-1 left-1/2 w-[3px] bg-ink"></div>
      </div>
    </div>
  {:else}
    <p class="text-sm opacity-70">No stock levels received yet</p>
  {/each}
  <!-- One action under the list, as the prototype does: buttons in every row don't fit in the sidebar -->
  <button class="{button} mt-3 bg-page" disabled={stock.length === 0 || cooldown.active} onclick={openForm}>
    Extra restock
  </button>
  {#if status}
    <p role="status" class="mt-3 font-semibold">{status}</p>
  {/if}
</section>

{#if formOpen}
  <ActionDialog
    title="Extra restock?"
    description="The Warehouse orders it from Hong Kong Novelty Goods through the message broker."
    send={(reason) => requestAction({ action_type: 'EXTRA_RESTOCK', sku, quantity, reason })}
    onsent={() => {
      cooldown.start();
      formOpen = false;
      status = `Extra restock sent for ${sku}`;
    }}
    onclose={() => (formOpen = false)}
  >
    <label class={label}>
      Product
      <select class={field} bind:value={sku}>
        {#each stock as item (item.sku)}
          <option value={item.sku}>{item.product_name} ({item.sku})</option>
        {/each}
      </select>
    </label>
    <label class={label}>
      Quantity
      <input class={field} type="number" min="1" required bind:value={quantity} />
    </label>
  </ActionDialog>
{/if}

{#if shortSku}
  <AffectedOrdersDialog sku={shortSku} onclose={() => (shortSku = '')} />
{/if}
