<script lang="ts">
  import PriorityBadge from '../atoms/PriorityBadge.svelte';
  import StatusBadge from '../atoms/StatusBadge.svelte';
  import { formatDate } from '#lib/format.js';
  import type { PrintJobStatus } from '#lib/status.js';
  import type { PrintJob } from '#lib/types.js';

  /**
   * The print queue as a table, one row per print job, in the order the API gives: the queue order
   * (US-PZ-08 AC1). A job with several products lists each SKU and its quantity on its own line.
   * The Action column has the next step of a job (US-PZ-02), Print failed on a printing job
   * (US-PZ-10 AC1) and Print again on a failed job (US-PZ-10 AC3). The page sends the requests;
   * the table only shows them.
   */
  let {
    jobs,
    busy = null,
    onadvance = () => {},
    onfail = () => {},
    onprintagain = () => {}
  }: {
    jobs: PrintJob[];
    /** The print_job_id of the job whose request is on its way; every action button is disabled meanwhile. */
    busy?: string | null;
    onadvance?: (job: PrintJob) => void;
    onfail?: (job: PrintJob) => void;
    onprintagain?: (job: PrintJob) => void;
  } = $props();

  /**
   * The text of the Advance button per status, saying what it does. A job that waits for its blanks,
   * is ready to ship or failed cannot be advanced, so it has no Advance button.
   */
  const NEXT_STEP: Partial<Record<PrintJobStatus, string>> = {
    QUEUED: 'Start printing',
    PRINTING: 'Mark printed',
    PRINTED: 'Ready to ship'
  };

  // Same look as the HK Export and Control Tower buttons, smaller so they fit in a row
  const BUTTON =
    'border-2 border-ink px-3 py-1 font-semibold whitespace-nowrap shadow-[3px_3px_0_var(--color-ink)] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-[1px_1px_0_var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-60';
</script>

<!-- Scrolls sideways on small screens instead of squeezing the columns. Relative, so the absolutely
     positioned sr-only texts of the buttons stay inside it instead of widening the whole page -->
<div class="relative overflow-x-auto">
  <table class="w-full border-collapse border-2 border-ink bg-white">
    <thead>
      <tr>
        <th class="border-b-2 border-ink p-2 text-left">Order</th>
        <th class="border-b-2 border-ink p-2 text-left">SKU</th>
        <th class="border-b-2 border-ink p-2 text-right">Quantity</th>
        <th class="border-b-2 border-ink p-2 text-left">Priority</th>
        <th class="border-b-2 border-ink p-2 text-left">Status</th>
        <th class="border-b-2 border-ink p-2 text-left">Expected ready</th>
        <th class="border-b-2 border-ink p-2 text-left">Action</th>
      </tr>
    </thead>
    <tbody>
      {#each jobs as job (job.print_job_id)}
        {@const nextStep = NEXT_STEP[job.status]}
        <tr class="align-top">
          <td class="border-b border-gray-300 p-2">
            <span class="font-semibold whitespace-nowrap">{job.order_number}</span>
            {#if job.is_reprint}
              <span class="ml-1 text-sm text-muted">(reprint)</span>
            {/if}
            <span class="block font-mono text-xs text-muted">{job.order_id}</span>
          </td>
          <td class="border-b border-gray-300 p-2">
            <ul>
              {#each job.items as item (item.order_item_id)}
                <li class="whitespace-nowrap">{item.sku}</li>
              {/each}
            </ul>
          </td>
          <td class="border-b border-gray-300 p-2 text-right">
            <ul>
              {#each job.items as item (item.order_item_id)}
                <li>{item.quantity}</li>
              {/each}
            </ul>
          </td>
          <td class="border-b border-gray-300 p-2"><PriorityBadge isPriority={job.is_priority} /></td>
          <td class="border-b border-gray-300 p-2"><StatusBadge status={job.status} /></td>
          <td class="border-b border-gray-300 p-2 whitespace-nowrap">{formatDate(job.expected_ready_date)}</td>
          <td class="border-b border-gray-300 p-2">
            <div class="flex gap-2">
              {#if nextStep}
                <button type="button" class="{BUTTON} bg-yellow" disabled={busy !== null} onclick={() => onadvance(job)}>
                  {busy === job.print_job_id ? 'Saving...' : nextStep}
                  <!-- Read out by screen readers only, so they know which order; the visible text stays part of the name -->
                  <span class="sr-only">{job.order_number}</span>
                </button>
              {/if}
              {#if job.status === 'PRINTING'}
                <!-- White, so the normal next step stays the one that stands out -->
                <button type="button" class="{BUTTON} bg-white" disabled={busy !== null} onclick={() => onfail(job)}>
                  Print failed
                  <span class="sr-only">{job.order_number}</span>
                </button>
              {/if}
              {#if job.status === 'FAILED'}
                <button type="button" class="{BUTTON} bg-yellow" disabled={busy !== null} onclick={() => onprintagain(job)}>
                  {busy === job.print_job_id ? 'Saving...' : 'Print again'}
                  <span class="sr-only">{job.order_number}</span>
                </button>
              {/if}
            </div>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
