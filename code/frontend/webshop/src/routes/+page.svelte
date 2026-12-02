<script lang="ts">
  type Product = {
    sku: string;
    name: string;
    price: number;
    icon: string;
    accent: string;
  };

  const products: Product[] = [
    { sku: 'TSH-001', name: 'Custom T-shirt', price: 24.95, icon: 'checkroom', accent: 'yellow' },
    { sku: 'MUG-001', name: 'Photo mug', price: 14.95, icon: 'local_cafe', accent: 'blue' },
    { sku: 'STF-001', name: 'Stuffed animal', price: 29.95, icon: 'toys', accent: 'magenta' },
    { sku: 'CSH-001', name: 'Cushion', price: 27.95, icon: 'weekend', accent: 'neutral' },
    { sku: 'PHC-001', name: 'Phone cover', price: 19.95, icon: 'smartphone', accent: 'yellow' },
    { sku: 'DUV-001', name: 'Duvet cover', price: 49.95, icon: 'bed', accent: 'blue' }
  ];

  let search = $state('');

  const filteredProducts = $derived(
    products.filter((product) =>
      `${product.name} ${product.sku}`.toLowerCase().includes(search.trim().toLowerCase())
    )
  );

  const formatPrice = (price: number) =>
    new Intl.NumberFormat('en-NL', { style: 'currency', currency: 'EUR' }).format(price);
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

    {#if filteredProducts.length > 0}
      <div class="product-grid">
        {#each filteredProducts as product (product.sku)}
          <article class="product-card">
            <div class={`product-art ${product.accent}`} aria-hidden="true">
              <span class="material-icons">{product.icon}</span>
            </div>
            <div class="product-info">
              <p class="sku">{product.sku}</p>
              <h3>{product.name}</h3>
              <div class="product-bottom">
                <p class="price">{formatPrice(product.price)}</p>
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
