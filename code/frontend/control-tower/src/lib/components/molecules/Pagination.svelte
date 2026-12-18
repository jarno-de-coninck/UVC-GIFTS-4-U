<script module lang="ts">
  /** The page sizes the employee can choose from; the first one is the API's default. */
  export const PAGE_SIZES = [25, 50, 100] as const;
  export type PageSize = (typeof PAGE_SIZES)[number];
</script>

<script lang="ts">
  /**
   * Pages through a long list (US-CT-01 AC1): how many items per page, which items are shown, and Previous and Next.
   * The page loads the items, so it gets the new page or page size through the callbacks.
   */
  let {
    page,
    pageSize,
    total,
    items = 'Orders',
    onpagechange,
    onpagesizechange
  }: {
    /** The page shown, counted from 1 */
    page: number;
    /** How many items one page has */
    pageSize: number;
    /** How many items there are on all pages together */
    total: number;
    /** What is in the list, with a capital, for the texts, e.g. "Notifications per page" */
    items?: string;
    onpagechange: (page: number) => void;
    onpagesizechange: (pageSize: PageSize) => void;
  } = $props();

  // At least 1, so an empty list is one page with both buttons disabled
  const lastPage = $derived(Math.max(1, Math.ceil(total / pageSize)));
  const first = $derived((page - 1) * pageSize + 1);
  const last = $derived(Math.min(page * pageSize, total));

  const pageButton = 'border-2 border-ink bg-white px-3 py-1 font-semibold disabled:opacity-40';
</script>

<nav aria-label="Pages of {items.toLowerCase()}" class="mt-4 flex flex-wrap items-center justify-between gap-4">
  <label class="font-semibold">
    {items} per page
    <select
      class="ml-2 border-2 border-ink bg-white px-2 py-1 font-normal"
      value={pageSize}
      onchange={(event) => onpagesizechange(Number(event.currentTarget.value) as PageSize)}
    >
      {#each PAGE_SIZES as size (size)}
        <option value={size}>{size}</option>
      {/each}
    </select>
  </label>
  <!-- aria-live: a screen reader hears which items are shown after Previous or Next -->
  <p aria-live="polite">
    {#if total > 0}{items} {first}–{last} of {total}{/if}
  </p>
  <div class="flex gap-2">
    <button type="button" class={pageButton} disabled={page <= 1} onclick={() => onpagechange(page - 1)}>
      <span aria-hidden="true">‹</span> Previous
    </button>
    <button type="button" class={pageButton} disabled={page >= lastPage} onclick={() => onpagechange(page + 1)}>
      Next <span aria-hidden="true">›</span>
    </button>
  </div>
</nav>
