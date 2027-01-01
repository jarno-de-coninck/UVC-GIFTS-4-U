<script lang="ts">
  import PriorityBadge from '../atoms/PriorityBadge.svelte';
  import StatusBadge from '../atoms/StatusBadge.svelte';
  import { formatDate } from '#lib/format.js';
  import type { PrintJob } from '#lib/types.js';

  /**
   * The print queue as a table, one row per print job, in the order the API gives: the queue order
   * (US-PZ-08 AC1). A job with several products lists each SKU and its quantity on its own line.
   */
  let { jobs }: { jobs: PrintJob[] } = $props();
</script>

<!-- Scrolls sideways on small screens instead of squeezing the columns -->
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
      </tr>
    </thead>
    <tbody>
      {#each jobs as job (job.print_job_id)}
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
        </tr>
      {/each}
    </tbody>
  </table>
</div>
