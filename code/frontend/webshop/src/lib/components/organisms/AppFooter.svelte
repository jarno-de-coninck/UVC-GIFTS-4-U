<script lang="ts">
  import { resolve } from '$app/paths';
  import Logo from '../atoms/Logo.svelte';

  /** The footer of the high-fidelity prototype. Help, Returns, Contact and About get a link once their pages exist. */
  const later = ['Help', 'Returns', 'Contact', 'About'];
</script>

<footer class="mt-6 border-t-2 border-ink bg-page">
  <div class="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-6 py-6 text-sm">
    <Logo />
    <ul class="flex flex-wrap items-center gap-x-2 gap-y-1" aria-label="Footer">
      <li><a href={resolve('/')} class="font-semibold underline">Shop</a></li>
      {#each later as item (item)}
        <li><span aria-hidden="true">·</span> {item}</li>
      {/each}
    </ul>
  </div>
</footer>
