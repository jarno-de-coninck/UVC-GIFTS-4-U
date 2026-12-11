<script lang="ts">
  import ProductCard from '../molecules/ProductCard.svelte';
  import type { Product } from '#lib/types/product.js';

  interface Props {
    products: Product[];
  }

  let { products }: Props = $props();
</script>

{#if products.length === 0}
  <p class="border-2 border-ink bg-white px-3.5 py-6 text-center text-muted">No gifts to show yet.</p>
{:else}
  <ul class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
    {#each products as product (product.sku)}
      <li class="flex"><div class="flex w-full flex-col"><ProductCard {product} /></div></li>
    {/each}
  </ul>
{/if}
