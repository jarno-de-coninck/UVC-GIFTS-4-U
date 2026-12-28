<script lang="ts">
  import Badge from '#lib/components/atoms/Badge.svelte';
  import { formatDay } from '#lib/format.js';
  import type { RestockOverview, StockItem } from '#lib/types.js';

  /** The open restock orders, and the stock of the overview for the product names. */
  let { restocks, stock }: { restocks: RestockOverview[]; stock: StockItem[] } = $props();

  /** Readable label and icon per restock status; label and icon together, so it never relies on colour alone. */
  const STATUS = {
    ORDERED: { label: 'Ordered', icon: 'shopping_cart' },
    CONFIRMED: { label: 'Confirmed', icon: 'task_alt' },
    IN_TRANSIT: { label: 'In transit', icon: 'local_shipping' },
    DELIVERED: { label: 'Delivered', icon: 'check_circle' }
  } as const;

  /** The product name from the stock card, or the SKU when no stock level of it has arrived yet. */
  const productName = (sku: string) => stock.find((item) => item.sku === sku)?.product_name ?? sku;

  /** "New expected delivery" after a delay, as in the prototype; without a date, Hong Kong hasn't confirmed yet. */
  function expectedDelivery({ expected_delivery_date, delay_reason }: RestockOverview): string {
    if (!expected_delivery_date) return 'No expected delivery yet';
    return `${delay_reason ? 'New expected delivery' : 'Expected delivery'} ${formatDay(expected_delivery_date)}`;
  }
</script>

<!-- The "Restock orders, Hong Kong" card in the sidebar of the overview, as in the prototype -->
<section class="border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
  <h2 class="mb-2 font-display text-[19px] leading-tight">Restock orders, Hong Kong</h2>
  {#each restocks as restock (restock.restock_order_id)}
    <div class="mb-3">
      <div>{productName(restock.sku)} ×{restock.quantity_ordered}</div>
      <div class="text-sm opacity-70">{restock.sku}</div>
      <!-- The status always, so a delayed restock order still shows when it is on its way; the delay next to it.
           A delay reason is free text of the partner, so it may wrap instead of running out of the sidebar -->
      <div class="flex flex-wrap gap-1">
        <Badge label={STATUS[restock.status].label} icon={STATUS[restock.status].icon} />
        {#if restock.delay_reason}
          <Badge label={restock.delay_reason} icon="assignment_late" tone="exception" wrap />
        {/if}
      </div>
      <div class="text-sm opacity-70">{expectedDelivery(restock)}</div>
    </div>
  {:else}
    <p class="text-sm opacity-70">No open restock orders</p>
  {/each}
</section>
