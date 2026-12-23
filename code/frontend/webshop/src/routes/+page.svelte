<script lang="ts">
  import { onMount } from 'svelte';
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
  import CategoryFilter from '#lib/components/molecules/CategoryFilter.svelte';
  import ProductGrid from '#lib/components/organisms/ProductGrid.svelte';
  import { fetchProducts } from '#lib/api/webshopApi.js';
  import { filterByCategory, type Category } from '#lib/productCategories.js';
  import { onePerProduct } from '#lib/sku.js';
  import type { Product } from '#lib/types/product.js';

  let products = $state<Product[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let category = $state<Category | 'all'>('all');

  const visible = $derived(filterByCategory(onePerProduct(products), category));

  async function loadProducts() {
    try {
      products = await fetchProducts();
      error = null;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not load the products.';
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void loadProducts();
  });
</script>

<PageHeader title="All gifts" subtitle="Pick a gift to personalise." />

{#if error}
  <p class="mb-4 border-2 border-ink bg-out-bg px-3.5 py-2.5 font-semibold" role="alert">
    Could not load the gifts: {error}.
  </p>
{/if}

{#if loading}
  <p class="text-muted">Loading gifts...</p>
{:else}
  <CategoryFilter selected={category} onselect={(chosen) => (category = chosen)} />
  <ProductGrid products={visible} catalogue={products} />
{/if}
