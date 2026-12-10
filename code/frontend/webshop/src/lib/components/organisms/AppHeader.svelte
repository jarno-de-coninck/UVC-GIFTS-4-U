<script>
  import { resolve } from '$app/paths';
</script>

<header class="border-b-2 border-ink bg-page">
  <div class="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-6 py-3">
    <div class="flex flex-wrap items-center gap-6">
      <a
        href={resolve('/')}
        class="inline-flex border-2 border-ink font-display text-sm shadow-[3px_3px_0_var(--color-ink)]"
        aria-label="GIFTS 4 U, home"
      >
        <b class="bg-ink px-2.5 py-1 font-normal text-white">GIFTS</b>
        <i class="bg-yellow px-2.5 py-1 not-italic text-ink">4</i>
        <i class="bg-blue px-2.5 py-1 not-italic text-ink">U</i>
      </a>
      <nav aria-label="Primary">
        <a href={resolve('/')} class="border-b-4 border-ink px-1.5 py-1 font-semibold" aria-current="page">Products</a>
      </nav>
    </div>
  </div>
</header>
