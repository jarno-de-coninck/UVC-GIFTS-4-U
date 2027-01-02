<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import Logo from '../atoms/Logo.svelte';

  /** The overview of all gifts and the page of one gift both belong to Products. */
  const onProducts = $derived(page.route.id === '/' || (page.route.id?.startsWith('/products') ?? false));
</script>

<header class="border-b-2 border-ink bg-page">
  <div class="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-6 py-3">
    <div class="flex flex-wrap items-center gap-6">
      <Logo />
      <nav aria-label="Primary">
        <a
          href={resolve('/')}
          class="border-b-4 px-1.5 py-1 font-semibold {onProducts ? 'border-ink' : 'border-transparent'}"
          aria-current={onProducts ? 'page' : undefined}>Products</a
        >
      </nav>
    </div>
  </div>
</header>
