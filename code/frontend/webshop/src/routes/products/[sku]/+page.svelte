<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { fetchProduct, type Product } from '../../../lib/api';
  import { productArt, defaultArt, formatPrice } from '../../../lib/products';
  import StockStatus from '../../../lib/components/StockStatus.svelte';

  let product = $state<Product | null>(null);
  let loading = $state(true);
  let error = $state('');

  const art = $derived(product ? (productArt[product.sku] ?? defaultArt) : defaultArt);

  onMount(async () => {
    try {
      product = await fetchProduct(page.params.sku ?? '');
    } catch {
      error = 'The product could not be loaded. Please try again later.';
    } finally {
      loading = false;
    }
  });
</script>

<svelte:head>
  <title>{product ? `${product.name} | GIFTS-4-U` : 'Product | GIFTS-4-U'}</title>
</svelte:head>

<header class="site-header">
  <a class="brand" href="/" aria-label="GIFTS-4-U home">
    <span class="brand-name">GIFTS</span><span class="brand-four">4</span><span class="brand-u">U</span>
  </a>
  <nav aria-label="Main navigation">
    <a class="active" href="/#catalogue">Products</a>
  </nav>
</header>

<main>
  <a class="back-link" href="/#catalogue">← All products</a>

  {#if loading}
    <p class="empty-state" role="status">Loading product…</p>
  {:else if error}
    <p class="empty-state" role="alert">{error}</p>
  {:else if product}
    <article class="product-detail">
      <div class={`product-art ${art.accent}`} aria-hidden="true">
        <span class="material-icons">{art.icon}</span>
      </div>
      <div class="detail-info">
        <p class="sku">{product.sku}</p>
        <h1>{product.name}</h1>
        <p class="price">{formatPrice(product.unit_price)}</p>
        <div class="detail-stock">
          <StockStatus {product} showDelivery />
        </div>
      </div>
    </article>
  {:else}
    <p class="empty-state" role="status">This product does not exist.</p>
  {/if}
</main>

<footer>
  <a class="brand footer-brand" href="/" aria-label="GIFTS-4-U home">
    <span class="brand-name">GIFTS</span><span class="brand-four">4</span><span class="brand-u">U</span>
  </a>
  <span>Gifts made personal.</span>
</footer>
