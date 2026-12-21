<script lang="ts">
  import VariantPicker from '../molecules/VariantPicker.svelte';
  import { getProductVisual } from '#lib/productVisuals.js';
  import { formatPrice, type Product } from '#lib/types/product.js';

  interface Props {
    product: Product;
    /** The catalogue, to choose another colour or size from. */
    products?: Product[];
  }

  let { product, products = [] }: Props = $props();

  const visual = $derived(getProductVisual(product.sku));
</script>

<div class="grid gap-8 md:grid-cols-2">
  <div
    class="flex h-80 items-center justify-center border-2 border-ink shadow-[4px_4px_0_var(--color-ink)] {visual.tile}"
    aria-hidden="true"
  >
    <span class="material-icons" style="font-size: 120px">{visual.icon}</span>
  </div>

  <div class="flex flex-col gap-4">
    <div>
      <h1>{product.name}</h1>
      <p class="mt-1 font-display text-2xl">{formatPrice(product.unit_price)}</p>
    </div>

    {#if product.in_stock}
      <div class="flex flex-col items-start gap-3">
        <p class="border-2 border-ink bg-ok-bg px-2.5 py-0.5 font-semibold text-ok-ink">
          <span class="material-icons" aria-hidden="true">check_circle</span> In stock
        </p>
        <p>
          <span class="material-icons" aria-hidden="true">local_shipping</span>
          Delivered in {product.expected_delivery_days} days
        </p>
      </div>
    {/if}

    <p class="text-[15px]">{product.description}</p>

    <VariantPicker sku={product.sku} {products} />
  </div>
</div>
