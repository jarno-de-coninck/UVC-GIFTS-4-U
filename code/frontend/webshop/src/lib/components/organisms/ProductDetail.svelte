<script lang="ts">
  import { getProductVisual } from '#lib/productVisuals.js';
  import { formatPrice, type Product } from '#lib/types/product.js';

  interface Props {
    product: Product;
  }

  let { product }: Props = $props();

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

    <p class="text-[15px]">{product.description}</p>
  </div>
</div>
