<script lang="ts">
  import { resolve } from '$app/paths';

  let {
    path,
    unread = 0
  }: {
    /** The path of the current page, so its link is underlined */
    path: string;
    /** How many notifications are unread, shown next to Notifications (US-CT-27 AC5) */
    unread?: number;
  } = $props();

  /** The pages in the nav, as in the prototype's header. An order's detail page belongs to Orders. */
  const LINKS = [
    { href: '/', label: 'Orders', isCurrent: (path: string) => path === '/' || path.startsWith('/orders') },
    { href: '/issues', label: 'Issues', isCurrent: (path: string) => path.startsWith('/issues') },
    { href: '/insights', label: 'Insights', isCurrent: (path: string) => path.startsWith('/insights') },
    { href: '/notifications', label: 'Notifications', isCurrent: (path: string) => path.startsWith('/notifications') }
  ] as const;
</script>

<!-- The prototype's header: the name, then the nav; the current page has a thick line under it -->
<header class="flex flex-wrap items-center gap-5 border-b-2 border-ink bg-page px-6 py-2.5">
  <b class="font-display">Control Tower</b>
  <nav class="flex gap-1.5">
    {#each LINKS as link (link.href)}
      <a
        class="border-b-4 px-2 py-1 font-semibold {link.isCurrent(path) ? 'border-ink' : 'border-transparent'}"
        href={resolve(link.href)}
        aria-current={link.isCurrent(path) ? 'page' : undefined}
      >
        {link.label}
        {#if link.href === '/notifications' && unread > 0}
          <!-- The yellow of the "New" badge on the page. sr-only: a screen reader also hears what the number means -->
          <span class="ml-1 border-2 border-ink bg-yellow px-1.5 text-sm">{unread} <span class="sr-only">unread</span></span>
        {/if}
      </a>
    {/each}
  </nav>
</header>
