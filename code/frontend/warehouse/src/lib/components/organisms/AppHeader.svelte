<script lang="ts">
  import { page } from '$app/state';
  import { resolve } from '$app/paths';

  const navItems = [
    { href: '/' as const, label: 'Stock' },
    { href: '/movements' as const, label: 'Movements' },
    { href: '/seasonal-thresholds' as const, label: 'Seasonal thresholds' }
  ];

  function isActive(href: string): boolean {
    return page.url.pathname === href;
  }
</script>

<header class="border-b-2 border-ink bg-page">
  <div class="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-6 py-3">
    <div class="flex flex-wrap items-center gap-6">
      <a
        href={resolve('/')}
        class="inline-flex border-2 border-ink font-display text-sm no-underline shadow-[3px_3px_0_var(--color-ink)]"
      >
        <b class="bg-ink px-2.5 py-1 font-normal text-white">GIFTS-4-U</b>
        <i class="bg-blue px-2.5 py-1 not-italic text-ink">WAREHOUSE</i>
      </a>
      <nav aria-label="Primary" class="flex flex-wrap items-center gap-4">
        {#each navItems as item (item.href)}
          <a
            href={resolve(item.href)}
            class="px-1.5 py-1 font-semibold no-underline {isActive(item.href)
              ? 'border-b-4 border-ink text-ink'
              : 'text-muted hover:text-ink'}"
            aria-current={isActive(item.href) ? 'page' : undefined}
          >
            {item.label}
          </a>
        {/each}
      </nav>
    </div>
  </div>
</header>
