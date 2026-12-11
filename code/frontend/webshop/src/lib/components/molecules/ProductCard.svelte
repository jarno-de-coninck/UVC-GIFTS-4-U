<script lang="ts">
  import { resolve } from '$app/paths';
  import { getProductVisual } from '#lib/productVisuals.js';
  import { formatPrice, type Product } from '#lib/types/product.js';

  interface Props {
    product: Product;
  }

  let { product }: Props = $props();

  const visual = $derived(getProductVisual(product.sku));
</script>

<article class="flex flex-col border-2 border-ink bg-white shadow-[4px_4px_0_var(--color-ink)]" data-sku={product.sku}>
  <div class="flex h-40 items-center justify-center border-b-2 border-ink {visual.tile}" aria-hidden="true">
    <span class="material-icons" style="font-size: 64px">{visual.icon}</span>
  </div>
  <div class="flex flex-1 flex-col gap-3 p-4">
    <div class="flex items-baseline justify-between gap-3">
      <h2 class="text-lg">{product.name}</h2>
      <span class="font-semibold tabular-nums">{formatPrice(product.unit_price)}</span>
    </div>
      <a
    href={resolve('/products/[sku]', { sku: product.sku })}
    class="mt-auto inline-block border-2 border-ink bg-yellow px-4 py-2 text-center font-semibold shadow-[3px_3px_0_var(--color-ink)]"
   aria-label={`View ${product.name}`}
  >
   View<span class="sr-only"> {product.name}</span>
   View
  </a>
  </div>
</article>
