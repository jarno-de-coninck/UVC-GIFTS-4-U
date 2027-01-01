<script lang="ts">
  import { onMount } from 'svelte';
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
  import PrintQueueTable from '#lib/components/organisms/PrintQueueTable.svelte';
  import { fetchPrintQueue, subscribeToPrintJobs } from '#lib/api/printzApi.js';
  import type { PrintJob } from '#lib/types.js';

  // null while loading, so the empty state only shows once the API answered with no jobs
  let jobs: PrintJob[] | null = $state(null);
  let failed = $state(false);

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  async function load() {
    const thisLoad = ++latestLoad;
    try {
      const loaded = await fetchPrintQueue();
      // Several changes in a burst start loads that can finish in any order: an older one must not overwrite a newer one
      if (thisLoad !== latestLoad) return;
      jobs = loaded;
      failed = false;
    } catch {
      // A failed reload keeps the last queue; the error only shows when there is nothing to show
      if (thisLoad === latestLoad && jobs === null) failed = true;
    }
  }

  onMount(() => {
    load();
    // The API sends a message after every change of a print job, so the table reloads without a page reload (US-PZ-08 AC3)
    return subscribeToPrintJobs(load);
  });
</script>

<PageHeader
  title="Print queue"
  subtitle="Print jobs from the GIFTS-4-U warehouse, B2B orders first, planned within the daily print capacity."
/>

{#if failed}
  <p role="alert" class="border-2 border-ink bg-yellow p-3 font-semibold">
    The print queue could not be loaded. Check that the PRINTZ API is running and try again.
  </p>
{:else if jobs?.length === 0}
  <p class="text-muted">No print jobs yet. They appear here as soon as the warehouse sends a print order.</p>
{:else if jobs}
  <PrintQueueTable {jobs} />
{/if}
