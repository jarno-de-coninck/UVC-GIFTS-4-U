<script lang="ts">
  import ProductCard from '../molecules/ProductCard.svelte';
  import { anyVariantInStock } from '#lib/sku.js';
  import type { Product } from '#lib/types/product.js';

  interface Props {
    /** One product per card. */
    products: Product[];
    /** Every SKU, to show a product as in stock when any of its colours and sizes is. */
    catalogue?: Product[];
  }

  let { products, catalogue = products }: Props = $props();
</script>

{#if products.length === 0}
  <p class="border-2 border-ink bg-white px-3.5 py-6 text-center text-muted">No gifts to show yet.</p>
{:else}
  <ul class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
    {#each products as product (product.sku)}
      <li class="flex"><div class="flex w-full flex-col"><ProductCard {product} inStock={anyVariantInStock(catalogue, product.sku)} /></div></li>
    {/each}
  </ul>
{/if}
