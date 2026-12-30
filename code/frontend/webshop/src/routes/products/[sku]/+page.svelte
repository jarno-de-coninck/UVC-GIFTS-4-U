<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import ProductDetail from '#lib/components/organisms/ProductDetail.svelte';
  import { fetchProduct, fetchProducts } from '#lib/api/webshopApi.js';
  import type { Product } from '#lib/types/product.js';

  let product = $state<Product | null>(null);
  let products = $state<Product[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);

  const sku = $derived(page.params.sku ?? '');

  async function loadProduct(requested: string) {
    let loaded: Product | null = null;
    let message: string | null = null;

    try {
      loaded = await fetchProduct(requested);
    } catch (err) {
      message = err instanceof Error ? err.message : 'Could not load the product.';
    }

    // The customer already chose another colour or size
    if (requested !== sku) return;

    product = loaded;
    error = message;
    loading = false;
  }

  /** Loads the other colours and sizes. Without them the page still shows the product. */
  async function loadVariants() {
    try {
      products = await fetchProducts();
    } catch (err) {
      console.error('Could not load the other colours and sizes:', err);
    }
  }

  // Choosing another colour or size only changes the SKU in the URL, the page itself stays
  $effect(() => {
    void loadProduct(sku);
  });

  onMount(() => {
    void loadVariants();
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
  <ProductDetail {product} {products} />
{:else if loading}
  <p class="text-muted">Loading gift...</p>
{:else if !error}
  <h1>Gift not found</h1>
  <p class="mt-2 text-muted">We do not have a gift with the code {sku}.</p>
{/if}
