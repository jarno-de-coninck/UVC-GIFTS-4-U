<script lang="ts">
  import { resolve } from '$app/paths';
</script>

<!-- The GIFTS-4-U logo, linking to the products. The header and the footer show this same logo (US-WS-22 AC1). -->
<a
  href={resolve('/')}
  class="inline-flex border-2 border-ink font-display text-sm shadow-[3px_3px_0_var(--color-ink)]"
  aria-label="GIFTS 4 U, home"
>
  <b class="bg-ink px-2.5 py-1 font-normal text-white">GIFTS</b>
  <i class="bg-yellow px-2.5 py-1 not-italic text-ink">4</i>
  <i class="bg-blue px-2.5 py-1 not-italic text-ink">U</i>
</a>
