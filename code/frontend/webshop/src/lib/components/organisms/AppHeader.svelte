<script>
  import { resolve } from '$app/paths';
  import Logo from '../atoms/Logo.svelte';
</script>

<header class="border-b-2 border-ink bg-page">
  <div class="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-6 py-3">
    <div class="flex flex-wrap items-center gap-6">
      <Logo />
      <nav aria-label="Primary">
        <a href={resolve('/')} class="border-b-4 border-ink px-1.5 py-1 font-semibold" aria-current="page">Products</a>
      </nav>
    </div>
  </div>
</header>
