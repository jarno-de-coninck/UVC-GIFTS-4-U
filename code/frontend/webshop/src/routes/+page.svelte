<script lang="ts">
  import { onMount } from 'svelte';
  import { fetchProducts, type Product } from '../lib/api';
  import { productArt, defaultArt, formatPrice } from '../lib/products';
  import StockStatus from '../lib/components/StockStatus.svelte';

  let products = $state<Product[]>([]);
  let loading = $state(true);
  let error = $state('');
  let search = $state('');

  onMount(async () => {
    try {
      products = await fetchProducts();
    } catch {
      error = 'The products could not be loaded. Please try again later.';
    } finally {
      loading = false;
    }
  });

  const filteredProducts = $derived(
    products.filter((product) =>
      `${product.name} ${product.sku}`.toLowerCase().includes(search.trim().toLowerCase())
    )
  );
</script>

<svelte:head>
  <meta name="description" content="Explore the six products in the GIFTS-4-U catalogue." />
</svelte:head>

<header class="site-header">
  <a class="brand" href="/" aria-label="GIFTS-4-U home">
    <span class="brand-name">GIFTS</span><span class="brand-four">4</span><span class="brand-u">U</span>
  </a>
  <nav aria-label="Main navigation">
    <a class="active" href="#catalogue">Products</a>
  </nav>
</header>

<main>
  <section class="intro" aria-labelledby="page-title">
    <div class="intro-copy">
      <p class="eyebrow">GIFTS-4-U COLLECTION</p>
      <h1 id="page-title">Find a gift worth keeping.</h1>
      <p class="intro-text">
        Explore our collection of gifts, ready to make personal.
      </p>
      <a class="primary-button" href="#catalogue">Browse products</a>
    </div>
    <div class="intro-mark" aria-hidden="true">
      <span>GIFT</span>
      <span>IDEAS</span>
      <span class="sparkle">✳</span>
    </div>
  </section>

  <section class="catalogue" id="catalogue" aria-labelledby="catalogue-title">
    <div class="section-heading">
      <div>
        <p class="eyebrow">THE COLLECTION</p>
        <h2 id="catalogue-title">All gifts</h2>
        <p class="muted">Browse all six products in our catalogue.</p>
      </div>
      <label class="search-field">
        <span class="visually-hidden">Search products</span>
        <span class="material-icons" aria-hidden="true">search</span>
        <input bind:value={search} type="search" placeholder="Search products" />
      </label>
    </div>

    {#if loading}
      <p class="empty-state" role="status">Loading products…</p>
    {:else if error}
      <p class="empty-state" role="alert">{error}</p>
    {:else if filteredProducts.length > 0}
      <div class="product-grid">
        {#each filteredProducts as product (product.sku)}
          {@const art = productArt[product.sku] ?? defaultArt}
          <article class="product-card">
            <div class={`product-art ${art.accent}`} aria-hidden="true">
              <span class="material-icons">{art.icon}</span>
            </div>
            <div class="product-info">
              <p class="sku">{product.sku}</p>
              <h3><a href={`/products/${product.sku}`}>{product.name}</a></h3>
              <div class="card-stock">
                <StockStatus {product} />
              </div>
              <div class="product-bottom">
                <p class="price">{formatPrice(product.unit_price)}</p>
                <span class="view-label">GIFTS-4-U</span>
              </div>
            </div>
          </article>
        {/each}
      </div>
    {:else}
      <p class="empty-state" role="status">No products match “{search}”.</p>
    {/if}
  </section>
</main>

<footer>
  <a class="brand footer-brand" href="/" aria-label="GIFTS-4-U home">
    <span class="brand-name">GIFTS</span><span class="brand-four">4</span><span class="brand-u">U</span>
  </a>
  <span>Gifts made personal.</span>
</footer>
