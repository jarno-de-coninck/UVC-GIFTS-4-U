<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import ProductDetail from '#lib/components/organisms/ProductDetail.svelte';
  import { fetchProduct } from '#lib/api/webshopApi.js';
  import type { Product } from '#lib/types/product.js';

  let product = $state<Product | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);

  async function loadProduct() {
    try {
      product = await fetchProduct(page.params.sku ?? '');
      error = null;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not load the product.';
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void loadProduct();
  });
</script>

<p class="mb-4">
  <a href={resolve('/')} class="font-semibold underline">
    <span class="material-icons" aria-hidden="true">arrow_back</span> All gifts
  </a>
</p>

{#if error}
  <p class="mb-4 border-2 border-ink bg-out-bg px-3.5 py-2.5 font-semibold" role="alert">
    Could not load the gift: {error}.
  </p>
{/if}

{#if product}
  <ProductDetail {product} />
{:else if loading}
  <p class="text-muted">Loading gift...</p>
{:else if !error}
  <h1>Gift not found</h1>
  <p class="mt-2 text-muted">We do not have a gift with the code {page.params.sku}.</p>
{/if}
