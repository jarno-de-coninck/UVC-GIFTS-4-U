<script lang="ts">
  interface Props {
    inStock: boolean;
  }

  let { inStock }: Props = $props();
</script>

<span
  class="inline-block border-2 border-ink px-2.5 py-0.5 font-semibold whitespace-nowrap {inStock
    ? 'bg-ok-bg text-ok-ink'
    : 'bg-out-bg text-ink'}"
>
  <span class="material-icons" aria-hidden="true">{inStock ? 'check_circle' : 'error'}</span>
  {inStock ? 'In stock' : 'Out of stock'}
</span>
