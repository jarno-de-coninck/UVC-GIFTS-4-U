<script lang="ts">
  import { onMount } from 'svelte';
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
  import PrintFailedForm from '#lib/components/molecules/PrintFailedForm.svelte';
  import PrintQueueTable from '#lib/components/organisms/PrintQueueTable.svelte';
  import { advancePrintJob, fetchPrintQueue, printAgain, reportPrintFailed, subscribeToPrintJobs } from '#lib/api/printzApi.js';
  import { RefusedError } from '#lib/errors.js';
  import type { PrintJob } from '#lib/types.js';

  // null while loading, so the empty state only shows once the API answered with no jobs
  let jobs: PrintJob[] | null = $state(null);
  let failed = $state(false);
  /** The print_job_id whose request is on its way, and why the last request was refused. */
  let busy: string | null = $state(null);
  let actionError: string | null = $state(null);
  /** The print_job_id whose Print failed form is open. */
  let failingId: string | null = $state(null);
  // Taken from the list, so a live update also updates the job in the form
  const failing = $derived.by(() => jobs?.find((row) => row.print_job_id === failingId) ?? null);
  /** The button that opened the form, so the focus goes back there when it closes. */
  let formOpener: HTMLElement | null = null;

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
      // The table now shows the latest state, so an old refusal would only confuse
      actionError = null;
    } catch {
      // A failed reload keeps the last queue; the error only shows when there is nothing to show
      if (thisLoad === latestLoad && jobs === null) failed = true;
    }
  }

  /** Shows the job the API returned. The live update reloads the queue too, but this doesn't wait for it. */
  function replaceJob(updated: PrintJob) {
    jobs = jobs?.map((row) => (row.print_job_id === updated.print_job_id ? updated : row)) ?? null;
  }

  /** Sends one button's request and shows the new job right away, or why it was refused. */
  async function act(job: PrintJob, request: (printJobId: string) => Promise<PrintJob>, failure: string) {
    busy = job.print_job_id;
    actionError = null;
    try {
      replaceJob(await request(job.print_job_id));
    } catch (error) {
      actionError = error instanceof RefusedError ? error.message : `${failure} Check that the PRINTZ API is running and try again.`;
    } finally {
      busy = null;
    }
  }

  const advance = (job: PrintJob) => act(job, advancePrintJob, 'The print job could not be moved to its next step.');
  const again = (job: PrintJob) => act(job, printAgain, 'The print job could not be printed again.');

  function openFailForm(job: PrintJob) {
    formOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    failingId = job.print_job_id;
  }

  function closeFailForm() {
    failingId = null;
    formOpener?.focus();
  }

  /** Saves the failed print (US-PZ-10 AC1). The API answers with the order, not the job, so the queue is loaded again. */
  async function saveFailed(printJobId: string, reason: string) {
    await reportPrintFailed(printJobId, reason);
    await load();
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
  {#if actionError}
    <p role="alert" class="mb-3 border-2 border-ink bg-yellow p-3 font-semibold">{actionError}</p>
  {/if}
  {#if failing}
    <!-- A new form per job, so a form opened for another job doesn't keep the old reason -->
    {#key failing.print_job_id}
      <PrintFailedForm job={failing} send={(reason) => saveFailed(failing.print_job_id, reason)} onclose={closeFailForm} />
    {/key}
  {/if}
  <PrintQueueTable {jobs} {busy} onadvance={advance} onfail={openFailForm} onprintagain={again} />
{/if}
