<script lang="ts">
  import StockBadge from '../atoms/StockBadge.svelte';
  import VariantPicker from '../molecules/VariantPicker.svelte';
  import PersonalisationPicker from '../molecules/PersonalisationPicker.svelte';
  import { cart as defaultCart, type Cart } from '#lib/cart.svelte.js';
  import { getProductVisual } from '#lib/productVisuals.js';
  import { formatPrice, type Product } from '#lib/types/product.js';
  import type { PersonalisationChoice } from '#lib/types/personalisation.js';

  interface Props {
    product: Product;
    /** The catalogue, to choose another colour or size from. */
    products?: Product[];
    /** The cart to add to; the browser's cart when left out. */
    cart?: Cart;
    /** Uploads a photo or logo; to the webshop API when left out. */
    upload?: (file: File) => Promise<string>;
  }

  let { product, products = [], cart = defaultCart, upload }: Props = $props();

  const visual = $derived(getProductVisual(product.sku));

  let choice = $state<PersonalisationChoice>('NONE');
  let text = $state('');
  let assetUrl = $state('');
  let quantity = $state(1);
  /** Confirmation after adding, read out by screen readers. */
  let added = $state('');

  const missingText = $derived(choice === 'TEXT' && text.trim() === '');
  const missingImage = $derived((choice === 'PHOTO' || choice === 'LOGO') && assetUrl === '');
  const validQuantity = $derived(Number.isInteger(quantity) && quantity >= 1);

  function addToCart() {
    if (missingText || missingImage || !validQuantity) return;
    cart.add({
      sku: product.sku,
      quantity,
      ...(choice === 'TEXT' && { personalisation: { type: choice, text: text.trim() } }),
      ...((choice === 'PHOTO' || choice === 'LOGO') && { personalisation: { type: choice, asset_url: assetUrl } })
    });
    added = `Added ${quantity} × ${product.name} to your cart.`;
  }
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

    <div class="flex flex-col items-start gap-3">
      <StockBadge inStock={product.in_stock} />
      {#if product.in_stock}
        <p>
          <span class="material-icons" aria-hidden="true">local_shipping</span>
          Delivered in {product.expected_delivery_days} days
        </p>
      {:else}
        <p>
          <span class="material-icons" aria-hidden="true">schedule</span>
          Can't be delivered within 6 days. Expected in about {product.expected_delivery_days} days.
        </p>
      {/if}
    </div>

    <p class="text-[15px]">{product.description}</p>

    <VariantPicker sku={product.sku} {products} />

    <PersonalisationPicker productName={product.name} bind:choice bind:text bind:assetUrl {upload} />

    <div class="flex flex-wrap items-end gap-3">
      <div>
        <label for="quantity" class="mb-1.5 block font-semibold">Quantity</label>
        <div class="flex">
          <button
            type="button"
            class="border-2 border-ink bg-white px-2.5 py-1.5 disabled:opacity-40"
            aria-label="One less"
            disabled={quantity <= 1}
            onclick={() => (quantity = Math.max(1, Math.floor(quantity) - 1))}
          >
            <span class="material-icons" aria-hidden="true">remove</span>
          </button>
          <input
            id="quantity"
            type="number"
            min="1"
            step="1"
            bind:value={quantity}
            class="w-16 border-y-2 border-ink bg-white px-2 py-1.5 text-center"
          />
          <button
            type="button"
            class="border-2 border-ink bg-white px-2.5 py-1.5"
            aria-label="One more"
            onclick={() => (quantity = Math.max(0, Math.floor(quantity || 0)) + 1)}
          >
            <span class="material-icons" aria-hidden="true">add</span>
          </button>
        </div>
      </div>

      <button
        type="button"
        class="border-2 border-ink bg-yellow px-5 py-2 font-semibold shadow-[4px_4px_0_var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
        disabled={missingText || missingImage || !validQuantity}
        onclick={addToCart}
      >
        <span class="material-icons" aria-hidden="true">shopping_cart</span>
        Add to cart
      </button>
    </div>

    {#if missingText}
      <p class="text-sm text-muted">Type the text you want on your {product.name.toLowerCase()}, or choose None.</p>
    {:else if missingImage}
      <p class="text-sm text-muted">Upload the {choice.toLowerCase()} you want on your {product.name.toLowerCase()}, or choose None.</p>
    {:else if !validQuantity}
      <p class="text-sm text-muted">Choose a quantity of at least 1.</p>
    {/if}
    <p role="status" class="font-semibold">{added}</p>
  </div>
</div>
