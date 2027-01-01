<script lang="ts">
  import { onMount } from 'svelte';
  import PageHeader from '#lib/components/molecules/PageHeader.svelte';
  import MachineBreakdownForm from '#lib/components/molecules/MachineBreakdownForm.svelte';
  import MachineDownBanner from '#lib/components/molecules/MachineDownBanner.svelte';
  import PrintFailedForm from '#lib/components/molecules/PrintFailedForm.svelte';
  import DailyCapacityPanel from '#lib/components/organisms/DailyCapacityPanel.svelte';
  import PrintQueueTable from '#lib/components/organisms/PrintQueueTable.svelte';
  import {
    advancePrintJob,
    confirmMachineRepair,
    fetchCapacity,
    fetchMachineState,
    fetchPrintQueue,
    printAgain,
    reportPrintFailed,
    setCapacity,
    simulateMachineBreakdown,
    subscribeToPrintJobs
  } from '#lib/api/printzApi.js';
  import { RefusedError } from '#lib/errors.js';
  import { formatTime } from '#lib/format.js';
  import type { DailyCapacity, MachineState, PrintJob } from '#lib/types.js';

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
  let breakdownOpen = $state(false);
  /** The confirmation of the last scenario, with the time it was sent (US-PZ-12 AC3). */
  let notice: string | null = $state(null);
  /** Whether the printer works; null until the API answered (US-PZ-09 AC3). */
  let machine: MachineState | null = $state(null);
  let repairing = $state(false);
  /** The daily capacity from today on; null until the API answered (US-PZ-06). */
  let capacity: DailyCapacity[] | null = $state(null);
  /** The button that opened a form, so the focus goes back there when it closes. */
  let formOpener: HTMLElement | null = null;

  /** Counts the loads, so only the newest one shows its result. */
  let latestLoad = 0;

  /** Loads the state of the printer. When that fails the page keeps the last state it knew. */
  async function loadMachine() {
    try {
      machine = await fetchMachineState();
    } catch {
      // The queue shows its own error when the API is down
    }
  }

  /** Loads the daily capacity. When that fails the page keeps the last days it knew. */
  async function loadCapacity() {
    try {
      capacity = await fetchCapacity();
    } catch {
      // The queue shows its own error when the API is down
    }
  }

  async function load() {
    // A breakdown in another tab also changes the jobs, so the live update loads the printer too
    loadMachine();
    // A new print job is planned on a day, so the planned jobs per day change with the queue (US-PZ-06 AC2)
    loadCapacity();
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
    notice = null;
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

  /** Opens one form at a time, and remembers the button that opened it. */
  function openForm(open: () => void) {
    formOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    failingId = null;
    breakdownOpen = false;
    open();
  }

  function closeForm() {
    failingId = null;
    breakdownOpen = false;
    formOpener?.focus();
  }

  const openFailForm = (job: PrintJob) => openForm(() => (failingId = job.print_job_id));
  const openBreakdownForm = () => openForm(() => (breakdownOpen = true));

  /** Saves the failed print (US-PZ-10 AC1). The API answers with the order, not the job, so the queue is loaded again. */
  async function saveFailed(job: PrintJob, reason: string) {
    await reportPrintFailed(job.print_job_id, reason);
    notice = `Failed print of ${job.order_number} sent at ${formatTime(new Date())}.`;
    await load();
  }

  /** Saves the machine breakdown (US-PZ-09 AC1) and says how many orders got later. */
  async function saveBreakdown(reason: string, delayHours: number) {
    const { affected_order_ids: orders } = await simulateMachineBreakdown(reason, delayHours);
    // load() below also loads the printer, which now shows as broken down
    const delayed =
      orders.length === 0
        ? 'No order was delayed, because no job was queued or printing.'
        : `${orders.length} ${orders.length === 1 ? 'order is' : 'orders are'} delayed by ${delayHours} ${delayHours === 1 ? 'hour' : 'hours'}.`;
    notice = `Machine breakdown sent at ${formatTime(new Date())}. ${delayed}`;
    await load();
  }

  /** Confirms the repair (US-PZ-09 AC3): printing continues and the queue keeps the new dates of the breakdown. */
  async function repair() {
    repairing = true;
    actionError = null;
    notice = null;
    try {
      machine = await confirmMachineRepair();
      notice = `Repair confirmed at ${formatTime(new Date())}. Printing continues.`;
      await load();
    } catch (error) {
      if (error instanceof RefusedError) {
        // Someone else confirmed it already: show the printer as it is now
        actionError = error.message;
        await loadMachine();
      } else {
        actionError = 'The repair could not be confirmed. Check that the PRINTZ API is running and try again.';
      }
    } finally {
      repairing = false;
    }
  }

  /** Sets the capacity of one day (US-PZ-06 AC1) and loads the days again, so the table shows it. */
  async function saveCapacity(capacityDate: string, maxJobsPerDay: number) {
    await setCapacity(capacityDate, maxJobsPerDay);
    await loadCapacity();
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

{#if machine?.status === 'BROKEN_DOWN'}
  <MachineDownBanner {machine} {repairing} onrepair={repair} />
{/if}

{#if failed}
  <p role="alert" class="border-2 border-ink bg-yellow p-3 font-semibold">
    The print queue could not be loaded. Check that the PRINTZ API is running and try again.
  </p>
{:else if jobs?.length === 0}
  <p class="text-muted">No print jobs yet. They appear here as soon as the warehouse sends a print order.</p>
{:else if jobs}
  <!-- While the printer is broken down the banner above shows it; a second breakdown has to wait for the repair -->
  {#if machine?.status !== 'BROKEN_DOWN'}
    <div class="mb-4">
      <button
        type="button"
        class="border-2 border-ink bg-white px-3 py-1 font-semibold shadow-[3px_3px_0_var(--color-ink)]"
        onclick={openBreakdownForm}
      >
        Machine breakdown
      </button>
    </div>
  {/if}
  {#if notice}
    <p role="status" class="mb-3 border-2 border-ink bg-white p-3 font-semibold">{notice}</p>
  {/if}
  {#if actionError}
    <p role="alert" class="mb-3 border-2 border-ink bg-yellow p-3 font-semibold">{actionError}</p>
  {/if}
  {#if failing}
    <!-- A new form per job, so a form opened for another job doesn't keep the old reason -->
    {#key failing.print_job_id}
      <PrintFailedForm job={failing} send={(reason) => saveFailed(failing, reason)} onclose={closeForm} />
    {/key}
  {/if}
  {#if breakdownOpen}
    <MachineBreakdownForm send={saveBreakdown} onclose={closeForm} />
  {/if}
  <PrintQueueTable {jobs} {busy} onadvance={advance} onfail={openFailForm} onprintagain={again} />
{/if}

<DailyCapacityPanel days={capacity} send={saveCapacity} />
