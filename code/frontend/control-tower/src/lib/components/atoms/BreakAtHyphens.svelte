<script lang="ts">
  /**
   * A code such as an order number or a SKU that may wrap after every hyphen (US-CT-45 AC5).
   * Chrome and Edge already do that, but Firefox doesn't between a hyphen and a digit,
   * so in Firefox the overview got wider than a 1366px screen.
   * <wbr> only adds a place to wrap: a copied code and a screen reader still get the same text.
   */
  let { text }: { text: string } = $props();
</script>

{#each text.split('-') as part, index (index)}{#if index > 0}-<wbr />{/if}{part}{/each}
