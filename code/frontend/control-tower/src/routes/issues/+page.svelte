<script lang="ts">
  import { onMount } from 'svelte';
  import IssuesTable from '#lib/components/organisms/IssuesTable.svelte';
  import Pagination, { PAGE_SIZES, type PageSize } from '#lib/components/molecules/Pagination.svelte';
  import { fetchExceptions, subscribeToOrders, updateException } from '#lib/api.js';
  import { FOLLOW_UP_LABELS, type FollowUpStatus } from '#lib/exceptions.js';
  import type { ExceptionChange, ListedException, Page } from '#lib/types.js';
  import type { Snapshot } from './$types';

  /** The page of issues shown; undefined until one is loaded for this filter, so it never says "No issues" too early */
  let list: Page<ListedException> | undefined = $state();
  /** The follow-up filter (US-CT-31 AC5): only the issues with this status, or '' for all active issues, so without the resolved ones */
  let followUp: FollowUpStatus | '' = $state('');
  /** Why the last change of an issue was not saved; '' when it was */
  let error = $state('');

  /** The page and page size asked for last, so a live update during Previous or Next doesn't undo the click. */
  let requestedPage = 1;
  let requestedSize: PageSize = PAGE_SIZES[0];

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  /** Loads the page asked for last. When that fails, the last list stays and the next live update loads it again. */
  async function load() {
    const thisLoad = ++latestLoad;
    try {
      const loaded = await fetchExceptions(followUp, requestedPage, requestedSize);
      // A burst of events starts several loads that can finish in any order: an older one must not overwrite a newer one
      if (thisLoad !== latestLoad) return;
      const lastPage = Math.max(1, Math.ceil(loaded.total / requestedSize));
      // Issues got another status and emptied this page of the filter: show the new last page instead of "No issues"
      if (requestedPage > lastPage) return showPage(lastPage);
      list = loaded;
    } catch {
      // Keeps the last list
    }
  }

  /** Shows another page, or another number of issues per page. */
  function showPage(page: number, pageSize = requestedSize) {
    requestedPage = page;
    requestedSize = pageSize;
    load();
  }

  /** Shows the issues with another follow-up status: the API filters, so every page of issues is searched. */
  function selectFollowUp(value: FollowUpStatus | '') {
    followUp = value;
    // It was about an issue in the old list
    error = '';
    // The old issues don't match the new filter, so a failed load must not leave them on screen
    list = undefined;
    showPage(1);
  }

  /** Saves the assignee or follow-up status of an issue (US-CT-31 AC1, AC3). The live update then loads the list again. */
  async function save({ exception_id }: ListedException, change: ExceptionChange): Promise<boolean> {
    try {
      await updateException(exception_id, change);
      error = '';
      return true;
    } catch {
      error = 'The change could not be saved. Try again.';
      return false;
    }
  }

  /** SvelteKit remembers the filter, page and page size in this tab, so Back from an order shows the same part of the list. */
  export const snapshot: Snapshot<{ followUp: FollowUpStatus | ''; page: number; pageSize: PageSize }> = {
    capture: () => ({ followUp, page: requestedPage, pageSize: requestedSize }),
    restore: (saved) => {
      followUp = saved.followUp;
      showPage(saved.page, saved.pageSize);
    }
  };

  onMount(() => {
    load();
    // The API sends a message after every event and every change of an issue, so the list updates without a page reload
    return subscribeToOrders(load);
  });
</script>

<h1>Issues</h1>
<label class="mb-4 inline-block font-semibold">
  Follow-up
  <select class="ml-2 border-2 border-ink bg-white px-2 py-1 font-normal" bind:value={() => followUp, selectFollowUp}>
    <option value="">All active issues</option>
    {#each Object.entries(FOLLOW_UP_LABELS) as [status, label] (status)}
      <option value={status}>{label}</option>
    {/each}
  </select>
</label>
{#if error}
  <p role="alert" class="mb-4 font-semibold text-magenta">{error}</p>
{/if}
{#if list}
  <!-- With a filter, the message says why the list is empty -->
  <IssuesTable issues={list.data} emptyMessage={followUp ? 'No issues with this follow-up status' : undefined} {save} />
  <Pagination
    items="Issues"
    page={list.page}
    pageSize={list.page_size}
    total={list.total}
    onpagechange={(page) => showPage(page)}
    onpagesizechange={(pageSize) => showPage(1, pageSize)}
  />
{/if}
