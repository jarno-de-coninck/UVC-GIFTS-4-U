<script lang="ts">
  import type { Product } from '../api';

  let { product, showDelivery = false }: { product: Product; showDelivery?: boolean } = $props();
</script>

<span class="stock-status" class:in={product.in_stock} class:out={!product.in_stock}>
  <span class="material-icons" aria-hidden="true">
    {product.in_stock ? 'check_circle' : 'remove_circle_outline'}
  </span>
  {product.in_stock ? 'In stock' : 'Out of stock'}
</span>
{#if showDelivery}
  <p class="delivery-time">Expected delivery in {product.expected_delivery_days} days</p>
{/if}
